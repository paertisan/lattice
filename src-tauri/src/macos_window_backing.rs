//! The view behind a translucent workspace window's web view
//! (`macos_window::apply_window_material` shows and hides it).
//!
//! On macOS 26 and later it is Liquid Glass, the system's own material
//! (`NSGlassEffectView`): a spike, to see what the glass does as a whole
//! window's backing. Earlier systems, and a Mac where the glass is switched
//! off, keep the under-window vibrancy (`NSVisualEffectView`) the window has
//! always had. Either way it is one plain `NSView` to the caller, so the
//! Reduce Transparency rule and the `translucent` setting, which decide
//! whether any backing shows at all, are untouched.
//!
//! To switch the glass off without a rebuild, and get the vibrancy back:
//!
//! ```text
//! defaults write app.leo1oel.researchwriter LatticeWindowGlass -bool NO
//! ```
//!
//! (`defaults delete … LatticeWindowGlass` brings it back.) The default is
//! read when a window first turns translucent, so relaunch after changing it.

use objc2::rc::Retained;
use objc2::MainThreadMarker;
use objc2_app_kit::NSView;
use objc2_foundation::NSRect;

/// The user default that switches the glass off (`NO`) or leaves it on.
const GLASS_DEFAULT: &str = "LatticeWindowGlass";

/// What a translucent window is backed with.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum BackingMaterial {
    /// Liquid Glass (`NSGlassEffectView`, macOS 26 and later).
    Glass,
    /// Under-window vibrancy (`NSVisualEffectView`).
    Vibrancy,
}

/// Glass where the system has it, unless the user default says no.
/// `preference` is `None` when the default was never written.
pub fn choose_backing(glass_available: bool, preference: Option<bool>) -> BackingMaterial {
    if glass_available && preference != Some(false) {
        BackingMaterial::Glass
    } else {
        BackingMaterial::Vibrancy
    }
}

/// Whether this system can draw the glass: macOS 26 or later, and the class
/// really is in the AppKit the process loaded. An app linked against an older
/// SDK is told an older version and keeps the vibrancy with the rest of its
/// older look.
fn glass_available() -> bool {
    objc2::available!(macos = 26.0) && objc2::runtime::AnyClass::get(c"NSGlassEffectView").is_some()
}

/// The `LatticeWindowGlass` default: `None` when it was never written.
fn glass_preference() -> Option<bool> {
    use objc2_foundation::{NSString, NSUserDefaults};

    let defaults = NSUserDefaults::standardUserDefaults();
    let key = NSString::from_str(GLASS_DEFAULT);
    defaults.objectForKey(&key).map(|_| defaults.boolForKey(&key))
}

/// A new backing view for a window whose content has `frame`, sized with it
/// from then on. The caller places it below the web view.
pub fn backing_view(mtm: MainThreadMarker, frame: NSRect) -> Retained<NSView> {
    use objc2_app_kit::NSAutoresizingMaskOptions;

    let view = match choose_backing(glass_available(), glass_preference()) {
        BackingMaterial::Glass => glass_view(mtm, frame),
        BackingMaterial::Vibrancy => vibrancy_view(mtm, frame),
    };
    view.setAutoresizingMask(
        NSAutoresizingMaskOptions::ViewWidthSizable | NSAutoresizingMaskOptions::ViewHeightSizable,
    );
    view
}

/// The system's regular glass over the whole window. Its corners are square:
/// the window clips its own, and a rounded sheet inside them would leave the
/// corners bare.
fn glass_view(mtm: MainThreadMarker, frame: NSRect) -> Retained<NSView> {
    use objc2_app_kit::{NSGlassEffectView, NSGlassEffectViewStyle};

    let view = NSGlassEffectView::initWithFrame(mtm.alloc(), frame);
    view.setStyle(NSGlassEffectViewStyle::Regular);
    view.setCornerRadius(0.0);
    Retained::into_super(view)
}

/// The vibrancy Synara's desktop app uses: the under-window material,
/// following the window's active state so a background window stops
/// recompositing.
fn vibrancy_view(mtm: MainThreadMarker, frame: NSRect) -> Retained<NSView> {
    use objc2_app_kit::{
        NSVisualEffectBlendingMode, NSVisualEffectMaterial, NSVisualEffectState, NSVisualEffectView,
    };

    let view = NSVisualEffectView::initWithFrame(mtm.alloc(), frame);
    view.setMaterial(NSVisualEffectMaterial::UnderWindowBackground);
    view.setBlendingMode(NSVisualEffectBlendingMode::BehindWindow);
    view.setState(NSVisualEffectState::FollowsWindowActiveState);
    Retained::into_super(view)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn glass_backs_the_window_only_where_the_system_has_it() {
        assert_eq!(choose_backing(true, None), BackingMaterial::Glass);
        assert_eq!(choose_backing(true, Some(true)), BackingMaterial::Glass);
        // An older system keeps the vibrancy whatever the default says.
        assert_eq!(choose_backing(false, None), BackingMaterial::Vibrancy);
        assert_eq!(choose_backing(false, Some(true)), BackingMaterial::Vibrancy);
    }

    #[test]
    fn the_user_default_switches_the_glass_off() {
        assert_eq!(choose_backing(true, Some(false)), BackingMaterial::Vibrancy);
        assert_eq!(choose_backing(false, Some(false)), BackingMaterial::Vibrancy);
    }

    #[test]
    fn the_availability_check_matches_the_class_being_loaded() {
        // Whatever this machine runs, saying yes without the class would
        // crash the first translucent window.
        if glass_available() {
            assert!(objc2::runtime::AnyClass::get(c"NSGlassEffectView").is_some());
        }
    }

    #[test]
    fn either_backing_builds_as_a_view_that_resizes_with_the_window() {
        use objc2_app_kit::NSAutoresizingMaskOptions;
        use objc2_foundation::{NSPoint, NSSize};

        // AppKit views are made on the main thread; the test harness runs elsewhere.
        let Some(mtm) = MainThreadMarker::new() else { return };
        let frame = NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(320.0, 240.0));
        let view = backing_view(mtm, frame);
        assert!(view.autoresizingMask().contains(
            NSAutoresizingMaskOptions::ViewWidthSizable
                | NSAutoresizingMaskOptions::ViewHeightSizable
        ));
    }
}
