package org.centfox.android.ui.remote

import androidx.activity.ComponentActivity
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Rule
import org.junit.runner.RunWith
import org.centfox.android.app.ThemeMode
import org.centfox.android.domain.remote.RemoteDeviceStatus
import org.centfox.android.domain.remote.link.LinkChannel
import org.centfox.android.domain.remote.link.LinkSnapshot
import org.centfox.android.domain.remote.link.LinkStatus
import org.centfox.android.domain.work.MirrorState
import org.centfox.android.resources.Res
import org.centfox.android.resources.remote_control_not_allowed
import org.centfox.android.ui.str
import org.centfox.android.ui.theme.CentfoxTheme
import kotlin.test.Test

@RunWith(AndroidJUnit4::class)
class RemoteDesktopScreenTest {
    @get:Rule
    val composeRule = createAndroidComposeRule<ComponentActivity>()

    @Test
    fun saysWhereToTurnRemoteControlOnWhenTheDesktopHasItOffForThisPhone() {
        val status = RemoteDeviceStatus("Mac", null, emptyList(), true, 0, desktopControl = false)
        val state = MirrorState(paired = true, link = LinkSnapshot(LinkStatus.Online, LinkChannel.Lan, peerOnline = true, desktop = status))
        composeRule.setContent {
            CentfoxTheme(ThemeMode.Dark) {
                RemoteDesktopScreen(state, viewerUrl = "wss://relay.example/v2/desktop/aaaaaaaaaaaaaaaa/viewer", onClose = {})
            }
        }
        composeRule.onNodeWithTag("remote.unavailable").assertTextEquals(str(Res.string.remote_control_not_allowed))
    }
}
