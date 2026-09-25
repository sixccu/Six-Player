package com.app.onemusicplayer

import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp

internal class SpicyDynamicBackgroundManager : SimpleViewManager<SpicyDynamicBackgroundView>() {
  override fun getName(): String = "SpicyDynamicBackground"

  override fun createViewInstance(context: ThemedReactContext): SpicyDynamicBackgroundView =
    SpicyDynamicBackgroundView(context)

  @ReactProp(name = "coverUri")
  fun setCoverUri(view: SpicyDynamicBackgroundView, value: String?) = view.setCoverUri(value)

  @ReactProp(name = "isPlaying", defaultBoolean = true)
  fun setIsPlaying(view: SpicyDynamicBackgroundView, value: Boolean) = view.setPlaying(value)

  @ReactProp(name = "animationEnabled", defaultBoolean = true)
  fun setAnimationEnabled(view: SpicyDynamicBackgroundView, value: Boolean) = view.setAnimationEnabled(value)

  override fun onDropViewInstance(view: SpicyDynamicBackgroundView) {
    view.dispose()
    super.onDropViewInstance(view)
  }
}
