import ExpoModulesCore
import UIKit

public final class InboxNavigationModule: Module {
  public func definition() -> ModuleDefinition {
    Name("InboxNavigation")
    View(InboxNavigationView.self) {
      Events("onFolderSelected")
      Prop("labels") { (view: InboxNavigationView, labels: [String]) in
        view.setLabels(labels)
      }
      Prop("selectedIndex") { (view: InboxNavigationView, index: Int) in
        view.select(index)
      }
      Prop("palette") { (view: InboxNavigationView, palette: [UIColor]) in
        view.bar.tintColor = palette[1]
      }
      Prop("dark") { (view: InboxNavigationView, dark: Bool) in
        view.overrideUserInterfaceStyle = dark ? .dark : .light
      }
    }
  }
}

final class InboxNavigationView: ExpoView, UITabBarDelegate {
  let onFolderSelected = EventDispatcher()
  let bar = UITabBar()
  private let symbols = ["tray", "clock", "checkmark.circle", "eye.slash"]

  private var selectedIndex = 0

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    bar.delegate = self
    addSubview(bar)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    let height = bar.sizeThatFits(bounds.size).height
    bar.frame = CGRect(x: 0, y: bounds.height - height, width: bounds.width, height: height)
  }

  func setLabels(_ labels: [String]) {
    // UIKit chooses the icon-only layout if the titles are missing at creation.
    if bar.items == nil {
      bar.items = zip(symbols, labels).enumerated().map { index, pair in
        let (symbol, label) = pair
        let title = String(label.prefix { $0 != "," })
        let item = UITabBarItem(title: title, image: UIImage(systemName: symbol),
                                selectedImage: UIImage(systemName: symbol + ".fill"))
        item.tag = index
        return item
      }
      select(selectedIndex)
      setNeedsLayout()
    }
    for (item, label) in zip(bar.items ?? [], labels) {
      item.accessibilityLabel = label
    }
  }

  func select(_ index: Int) {
    selectedIndex = index
    guard let items = bar.items, items.indices.contains(index) else { return }
    bar.selectedItem = items[index]
  }

  func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
    onFolderSelected(["index": item.tag])
  }
}
