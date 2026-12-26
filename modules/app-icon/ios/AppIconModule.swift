import ExpoModulesCore
import UIKit

/// Names written by plugins/with-app-icons.js into the asset catalog.
private let iconPrefix = "AppIcon-"

public class AppIconModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AppIcon")

    /// `nil` while the release's own icon is on.
    Function("getIcon") { () -> String? in
      let name = DispatchQueue.mainSync { UIApplication.shared.alternateIconName }
      return name?.replacingOccurrences(of: iconPrefix, with: "")
    }

    /// `nil` goes back to the release's own icon.
    AsyncFunction("setIcon") { (id: String?, promise: Promise) in
      guard UIApplication.shared.supportsAlternateIcons else {
        promise.reject("UNSUPPORTED", "This device cannot change the app icon")
        return
      }
      UIApplication.shared.setAlternateIconName(id.map { iconPrefix + $0 }) { error in
        if let error {
          promise.reject("CHANGE_FAILED", error.localizedDescription)
        } else {
          promise.resolve(nil)
        }
      }
    }.runOnQueue(.main)
  }
}

private extension DispatchQueue {
  static func mainSync<T>(_ work: () -> T) -> T {
    Thread.isMainThread ? work() : DispatchQueue.main.sync(execute: work)
  }
}
