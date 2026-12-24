package expo.modules.wheelymedia

import android.service.notification.NotificationListenerService

/**
 * Android only tells an app what is playing if it has "Notification access",
 * which needs this service to exist. It deliberately reads no notifications.
 */
class NowPlayingService : NotificationListenerService()
