const fs = require("fs");
const path = require("path");
const {
  withAndroidManifest,
  withDangerousMod,
  withXcodeProject,
} = require("@expo/config-plugins");

// The one list, shared with the screen that shows the choices.
const { default: DEFAULT_ICON, icons: ICONS } = require("../src/modules/app-icon/appIcons.json");

/**
 * The icons a user can pick in the profile.
 *
 * Android: a launcher entry (activity-alias) per icon, all opening
 * MainActivity, with only the default one enabled. MainActivity itself leaves
 * the launcher, or there would be two icons. An alias' name must never change
 * between releases: the phone remembers the user's choice by it.
 *
 * iOS: an alternate icon set per icon in the asset catalog.
 */
function withAndroidAliases(config) {
  return withAndroidManifest(config, (config) => {
    const application = config.modResults.manifest.application?.[0];
    const main = application?.activity?.find((item) => item.$["android:name"] === ".MainActivity");
    if (!main) throw new Error("with-app-icons: MainActivity not found");

    main["intent-filter"] = (main["intent-filter"] ?? []).filter(
      (filter) =>
        !filter.category?.some(
          (category) => category.$["android:name"] === "android.intent.category.LAUNCHER",
        ),
    );
    application["activity-alias"] = [
      ...(application["activity-alias"] ?? []).filter(
        (alias) => !alias.$["android:name"].startsWith(".AppIcon_"),
      ),
      ...ICONS.map((id) => ({
        $: {
          "android:name": `.AppIcon_${id}`,
          "android:targetActivity": ".MainActivity",
          "android:enabled": String(id === DEFAULT_ICON),
          "android:exported": "true",
          "android:icon": `@mipmap/app_icon_${id}`,
          "android:roundIcon": `@mipmap/app_icon_${id}`,
        },
        "intent-filter": [
          {
            action: [{ $: { "android:name": "android.intent.action.MAIN" } }],
            category: [{ $: { "android:name": "android.intent.category.LAUNCHER" } }],
          },
        ],
      })),
    ];
    return config;
  });
}

function withAndroidImages(config) {
  return withDangerousMod(config, [
    "android",
    (config) => {
      const assets = path.join(config.modRequest.projectRoot, "assets", "app-icons");
      const res = path.join(config.modRequest.platformProjectRoot, "app", "src", "main", "res");
      const adaptive = path.join(res, "mipmap-anydpi-v26");
      const bitmaps = path.join(res, "mipmap-xxxhdpi");
      fs.mkdirSync(adaptive, { recursive: true });
      fs.mkdirSync(bitmaps, { recursive: true });
      for (const id of ICONS) {
        fs.copyFileSync(
          path.join(assets, "android", `${id}.webp`),
          path.join(bitmaps, `app_icon_${id}_art.webp`),
        );
        // Android 7 has no adaptive icons and shows this picture as it is.
        fs.copyFileSync(
          path.join(assets, "preview", `${id}.webp`),
          path.join(bitmaps, `app_icon_${id}.webp`),
        );
        fs.writeFileSync(
          path.join(adaptive, `app_icon_${id}.xml`),
          `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/app_icon_${id}_art"/>
    <foreground android:drawable="@android:color/transparent"/>
</adaptive-icon>
`,
        );
      }
      return config;
    },
  ]);
}

function withIosImages(config) {
  config = withDangerousMod(config, [
    "ios",
    (config) => {
      const assets = path.join(config.modRequest.projectRoot, "assets", "app-icons", "ios");
      const catalog = path.join(
        config.modRequest.platformProjectRoot,
        config.modRequest.projectName,
        "Images.xcassets",
      );
      for (const id of ICONS.filter((item) => item !== DEFAULT_ICON)) {
        const set = path.join(catalog, `AppIcon-${id}.appiconset`);
        fs.mkdirSync(set, { recursive: true });
        fs.copyFileSync(path.join(assets, `${id}.png`), path.join(set, "icon.png"));
        fs.writeFileSync(
          path.join(set, "Contents.json"),
          JSON.stringify(
            {
              images: [
                { filename: "icon.png", idiom: "universal", platform: "ios", size: "1024x1024" },
              ],
              info: { author: "expo", version: 1 },
            },
            null,
            2,
          ),
        );
      }
      return config;
    },
  ]);
  return withXcodeProject(config, (config) => {
    const configurations = config.modResults.pbxXCBuildConfigurationSection();
    for (const item of Object.values(configurations)) {
      if (item?.buildSettings?.ASSETCATALOG_COMPILER_APPICON_NAME) {
        item.buildSettings.ASSETCATALOG_COMPILER_INCLUDE_ALL_APPICON_ASSETS = "YES";
      }
    }
    return config;
  });
}

module.exports = (config) => withIosImages(withAndroidImages(withAndroidAliases(config)));
