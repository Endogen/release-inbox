package io.github.endogen.navigation

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.view.ContextThemeWrapper
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import com.google.android.material.bottomnavigation.BottomNavigationView
import com.google.android.material.navigation.NavigationBarView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView

class InboxNavigationModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("InboxNavigation")
    View(InboxNavigation::class) {
      Events("onFolderSelected")
      Prop("labels") { view: InboxNavigation, labels: List<String> -> view.labels(labels) }
      Prop("selectedIndex") { view: InboxNavigation, index: Int ->
        view.bar.menu.getItem(index).isChecked = true
      }
      Prop("palette") { view: InboxNavigation, colors: List<String> -> view.colors(colors) }
    }
  }
}

class InboxNavigation(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override val shouldUseAndroidLayout = true
  private val onFolderSelected by EventDispatcher()
  val bar = BottomNavigationView(
    ContextThemeWrapper(context, com.google.android.material.R.style.Theme_Material3_DayNight_NoActionBar)
  )

  init {
    // The surrounding SafeAreaView already handles the system navigation inset.
    bar.setOnApplyWindowInsetsListener { _, insets -> insets }
    bar.elevation = 0f
    bar.labelVisibilityMode = NavigationBarView.LABEL_VISIBILITY_LABELED
    bar.isItemHorizontalTranslationEnabled = false
    val icons = listOf(R.drawable.inbox, R.drawable.snoozed, R.drawable.read, R.drawable.hidden)
    icons.forEachIndexed { index, icon ->
      bar.menu.add(0, index + 1, index, "").setIcon(icon)
    }
    bar.setOnItemSelectedListener { item ->
      onFolderSelected(mapOf("index" to item.order))
      true
    }
    addView(bar, LayoutParams(MATCH_PARENT, MATCH_PARENT))
  }

  fun labels(labels: List<String>) {
    labels.forEachIndexed { index, label ->
      val item = bar.menu.getItem(index)
      item.title = label.substringBefore(',')
      item.contentDescription = label
    }
  }

  fun colors(colors: List<String>) {
    val (background, active, muted, indicator) = colors.map(Color::parseColor)
    val states = arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf())
    val tint = ColorStateList(states, intArrayOf(active, muted))
    bar.setBackgroundColor(background)
    bar.itemTextColor = tint
    bar.itemIconTintList = tint
    bar.itemActiveIndicatorColor = ColorStateList.valueOf(indicator)
  }
}
