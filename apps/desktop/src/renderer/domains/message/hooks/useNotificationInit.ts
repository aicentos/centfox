import { useSSEEvent } from "@shared/hooks/useSSEEvent";
import {
	type AnnouncementVO,
	fetchAnnouncementImageUrl,
	fetchAnnouncements,
	fetchNotifications,
	fetchNotificationUnread,
	isTransientNetworkError,
	type NotificationVO,
} from "@shared/lib/api";
import {
	announcementImageUrlsAtom,
	announcementsAtom,
	announcementUnreadAtom,
	authSignedInAtom,
	notificationCenterOpenAtom,
	notificationsAtom,
	stationUnreadAtom,
} from "@shared/store/atoms";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { useCallback, useEffect } from "react";

/**
 * 站内信初始化：登录后拉取列表与未读数，并监听 SSE "notification:new" 实时插入。
 */
export function useNotificationInit(): void {
	const token = useAtomValue(authTokenAtom);
	const setList = useSetAtom(notificationsAtom);
	const setUnread = useSetAtom(stationUnreadAtom);
	const setAnnouncements = useSetAtom(announcementsAtom);
	const setAnnouncementUnread = useSetAtom(announcementUnreadAtom);
	const setImageUrls = useSetAtom(announcementImageUrlsAtom);

	/** 有配图的公告惰性拉一次字节→ object URL；已缓存的（含版本）直接跳过。 */
	const resolveImages = useCallback(
		(items: readonly AnnouncementVO[]) => {
			for (const item of items) {
				if (!item.has_image) continue;
				// 版本 = published_at：重发会刷新发布时间，图也跟着换，缓存键必须跟它走，
				// 否则「编辑后换了图，客户端永远是旧图」。
				void fetchAnnouncementImageUrl(item.id, item.published_at)
					.then((url) => setImageUrls((current) => ({ ...current, [item.id]: url })))
					.catch(() => undefined);
			}
		},
		[setImageUrls],
	);

	const refresh = useCallback(async () => {
		const [notifications, stationUnread, announcements] = await Promise.all([
			fetchNotifications({ page: 1, page_size: 50 }).catch((error: unknown) => {
				if (!isTransientNetworkError(error)) console.error(error);
				return null;
			}),
			fetchNotificationUnread().catch((error: unknown) => {
				if (!isTransientNetworkError(error)) console.error(error);
				return null;
			}),
			fetchAnnouncements().catch((error: unknown) => {
				if (!isTransientNetworkError(error)) console.error(error);
				return null;
			}),
		]);
		if (notifications !== null) setList(notifications.list ?? []);
		if (stationUnread !== null) setUnread(stationUnread);
		if (announcements !== null) {
			setAnnouncements(sortFeed(announcements.list ?? []));
			setAnnouncementUnread(announcements.unread ?? 0);
			resolveImages(announcements.list ?? []);
		}
	}, [setList, setUnread, setAnnouncements, setAnnouncementUnread, resolveImages]);

	useSSEEvent(
		"notification:new",
		useCallback(
			(data: unknown) => {
				const payload = data as { notification?: NotificationVO; unread?: number };
				if (payload.notification) {
					setList((prev) => [payload.notification as NotificationVO, ...prev]);
				}
				if (typeof payload.unread === "number") {
					setUnread(payload.unread);
				} else {
					setUnread((prev) => prev + 1);
				}
			},
			[setList, setUnread],
		),
	);

	useEffect(() => {
		if (!token) {
			setList([]);
			setUnread(0);
			return;
		}
		void fetchNotifications(token, { page: 1, page_size: 50 })
			.then((res) => setList(res.list ?? []))
			.catch(console.error);
		void fetchNotificationUnread(token).then(setUnread).catch(console.error);
	}, [token, setList, setUnread]);
}
