//! The desktop window that runs Lattice's own page, and showing the first one.

use crate::app_state::MAIN_WINDOW_LABEL;
use tauri::{AppHandle, Manager, WebviewWindow, WebviewWindowBuilder};

/// A desktop workspace window: the launch window (`center`) or a project
/// window, which the window-state plugin places. The main window in
/// tauri.conf.json has `create: false` so it gets this same constrained popup
/// policy.
pub(crate) fn workspace_window(
    app: &AppHandle, label: &str, center: bool,
) -> tauri::Result<WebviewWindow> {
    let builder = WebviewWindowBuilder::new(app, label, tauri::WebviewUrl::default())
        .title(app.package_info().name.as_str())
        .inner_size(1440.0, 900.0)
        .min_inner_size(640.0, 680.0)
        .background_color(tauri::window::Color(0xF7, 0xF7, 0xF6, 0xFF))
        .on_new_window(|url, _| {
            if crate::open_slide_presenter::is_presenter_url(&url) {
                tauri::webview::NewWindowResponse::Allow
            } else {
                tauri::webview::NewWindowResponse::Deny
            }
        });
    let builder =
        crate::saved_downloads::report_saved(if center { builder.center() } else { builder });
    let window = crate::title_bar::overlay(builder).build()?;
    #[cfg(windows)]
    crate::window_placement::keep_reachable(&window);
    crate::traffic_lights::install_traffic_light_alignment(&window);
    crate::macos_window::apply_window_material(
        &window,
        &crate::macos_window::WindowMaterial::at_launch(),
    );
    crate::macos_window::render_at_display_refresh_rate(&window);
    #[cfg(all(feature = "perf-lab", target_os = "macos"))]
    crate::perf_lab::tune_wkwebview(&window);
    Ok(window)
}

pub(crate) fn show_desktop_window(app: &AppHandle) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    app.set_activation_policy(tauri::ActivationPolicy::Regular)
        .map_err(|error| format!("Could not show Lattice in the Dock: {error}"))?;
    let window = match app.get_webview_window(MAIN_WINDOW_LABEL) {
        Some(window) => {
            window.show().map_err(|error| format!("Could not show the Lattice window: {error}"))?;
            window
        }
        None => workspace_window(app, MAIN_WINDOW_LABEL, true)
            .map_err(|error| format!("Could not create the Lattice window: {error}"))?,
    };
    let _ = window.set_focus();
    Ok(())
}
