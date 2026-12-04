from django.urls import path

from stories import views

urlpatterns = [
    path("api/v1/accounts/current_user/", views.current_user),
    path("api/v1/feed/reels_tray/", views.reels_tray),
    path("api/v1/feed/reels_media/", views.reels_media),
    path("api/v1/feed/timeline/", views.timeline),
    path("api/v1/media/seen/", views.media_seen),
    path("api/v1/story_interactions/send_story_like/", views.send_story_like),
    path("api/v1/story_interactions/unsend_story_like/", views.unsend_story_like),
    path("api/v1/direct_v2/threads/broadcast/reel_share/", views.reel_share),
    path("api/v1/discover/ayml/", views.suggested_users),
    path("api/v1/debug/reset_seen/", views.reset_seen),
    # story upload
    path("api/v1/rupload_igphoto/<str:upload_id>/", views.rupload_igphoto),
    path("api/v1/media/configure_to_story/", views.configure_to_story),
    path("api/v1/media/<str:media_id>/delete/", views.delete_media),
    # link shim (l.instagram.com equivalent)
    path("l/", views.link_shim),
    path("api/v1/link/session/", views.link_session),
]
