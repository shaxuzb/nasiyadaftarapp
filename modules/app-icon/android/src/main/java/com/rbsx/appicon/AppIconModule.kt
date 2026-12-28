package com.rbsx.appicon

import android.content.ComponentName
import android.content.Context
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.os.Build
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** The launcher entries written by plugins/with-app-icons.js, one per icon. */
private const val ALIAS_PREFIX = "AppIcon_"

/**
 * The app's icon on the home screen. Android has no "change icon" call: each
 * icon is a launcher entry of its own, and only the chosen one is enabled.
 */
class AppIconModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("AppIcon")

    Function("getIcon") {
      aliases().firstOrNull(::isEnabled)?.let(::idOf)
    }

    AsyncFunction("setIcon") { id: String ->
      val all = aliases()
      val chosen = all.firstOrNull { idOf(it) == id }
        ?: throw CodedException("UNKNOWN_ICON", "Icon \"$id\" is not in this build", null)
      // The new one first: the app must never be without a launcher entry.
      setEnabled(chosen, true)
      all.filter { it.name != chosen.name }.forEach { setEnabled(it, false) }
    }
  }

  private fun aliases(): List<ActivityInfo> {
    val manager = context.packageManager
    val flags = PackageManager.GET_ACTIVITIES or PackageManager.MATCH_DISABLED_COMPONENTS
    val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      manager.getPackageInfo(
        context.packageName,
        PackageManager.PackageInfoFlags.of(flags.toLong()),
      )
    } else {
      @Suppress("DEPRECATION")
      manager.getPackageInfo(context.packageName, flags)
    }
    return info.activities.orEmpty()
      .filter { it.targetActivity != null && it.name.contains(".$ALIAS_PREFIX") }
  }

  private fun idOf(alias: ActivityInfo) = alias.name.substringAfterLast(ALIAS_PREFIX)

  private fun component(alias: ActivityInfo) = ComponentName(context.packageName, alias.name)

  private fun isEnabled(alias: ActivityInfo): Boolean =
    when (context.packageManager.getComponentEnabledSetting(component(alias))) {
      PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
      // Never chosen: as the manifest of this release says.
      PackageManager.COMPONENT_ENABLED_STATE_DEFAULT -> alias.enabled
      else -> false
    }

  private fun setEnabled(alias: ActivityInfo, enabled: Boolean) {
    context.packageManager.setComponentEnabledSetting(
      component(alias),
      if (enabled) PackageManager.COMPONENT_ENABLED_STATE_ENABLED
      else PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
      PackageManager.DONT_KILL_APP,
    )
  }
}
