package org.centfox.android.ui.settings

import android.os.Build
import org.centfox.android.core.DeviceName

actual fun phoneModel(): String = DeviceName.pick(null, Build.MANUFACTURER, Build.MODEL)
