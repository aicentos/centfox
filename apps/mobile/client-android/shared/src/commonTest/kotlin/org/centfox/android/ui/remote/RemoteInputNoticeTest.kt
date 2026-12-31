package org.centfox.android.ui.remote

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import org.centfox.android.domain.remote.RemoteInputState
import org.centfox.android.resources.Res
import org.centfox.android.resources.remote_input_permission_denied
import org.centfox.android.resources.remote_input_unsupported

class RemoteInputNoticeTest {
    @Test
    fun unsupportedInputIsViewOnlyWithItsOwnNotice() {
        assertEquals(Res.string.remote_input_unsupported, remoteInputNotice(RemoteInputState.Unsupported))
        assertEquals(Res.string.remote_input_permission_denied, remoteInputNotice(RemoteInputState.PermissionDenied))
    }

    @Test
    fun readyOrUnreportedInputStaysInteractive() {
        assertNull(remoteInputNotice(RemoteInputState.Ready))
        assertNull(remoteInputNotice(null))
    }
}
