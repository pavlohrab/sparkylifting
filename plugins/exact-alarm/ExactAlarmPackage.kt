// From SparkyFitness v1.14.1 (cb7c3f260), SparkyFitnessMobile/targets/android-exact-alarm/kotlin/com/sparkyapps/sparkyfitness/exactalarm/ExactAlarmPackage.kt
// Copyright and license: see LICENSE. Changes: the package name.
package app.sparkylifting.exactalarm

import android.view.View
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ReactShadowNode
import com.facebook.react.uimanager.ViewManager

class ExactAlarmPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> {
        return listOf(ExactAlarmModule(reactContext))
    }

    override fun createViewManagers(
        reactContext: ReactApplicationContext,
    ): List<ViewManager<View, ReactShadowNode<*>>> {
        return emptyList()
    }
}
