//! Music examples engraved while the paper typesets.
//!
//! lyluatex hands each `lilypond` block of a document to LilyPond from
//! inside the TeX run, which TeX allows only under full shell escape: the
//! restricted list a trusted project's build runs with by default names a
//! handful of TeX's own tools, and under it the package stops at "LilyPond
//! could not be started". So the build of a trusted project asks for the
//! full kind, for a document that loads the package and for no other.

use crate::latex::build_log::advice;
use crate::models::{Diagnostic, ProjectManifest};
use crate::project;
use std::fs;
use std::path::Path;

/// `-shell-escape` for a build of `document` (named relative to `root`) that
/// engraves music examples, in a project whose writer allowed shell escape.
pub(super) fn shell_escape_arg(
    root: &Path, manifest: &ProjectManifest, document: &str,
) -> Option<&'static str> {
    if !manifest.trusted {
        return None;
    }
    let text = fs::read_to_string(root.join(document)).ok()?;
    loads_lyluatex(&text).then_some("-shell-escape")
}

/// The project has not allowed shell escape, so no example was engraved.
pub(super) const UNTRUSTED: &str = "music-examples-untrusted";
/// Shell escape is allowed and LilyPond still did not start: it is not installed, or not where the build looks.
pub(super) const NO_LILYPOND: &str = "music-examples-no-lilypond";

/// The notice for a typeset of a project at `root` whose log (`tex_log`)
/// shows lyluatex stopping at its first example. The package blames the
/// engine's `--shell-escape` option and its own `program` setting; in
/// Lattice the first is a project setting and the second is rarely set, so
/// the notice names what the writer can change.
pub(super) fn not_engraved(root: &Path, tex_log: &str) -> Option<Diagnostic> {
    if !tex_log.contains("Module lyluatex Error: LilyPond could not be started") {
        return None;
    }
    let trusted = project::read_manifest(root).is_ok_and(|manifest| manifest.trusted);
    Some(if trusted {
        advice(
            "error",
            NO_LILYPOND,
            &[],
            "LilyPond could not be started to engrave this paper's music examples. Install LilyPond, then build again.".to_string(),
        )
    } else {
        advice(
            "error",
            UNTRUSTED,
            &[],
            "This paper's music examples are engraved by LilyPond as it builds. Turn on Allow shell escape in the project's settings, then build again.".to_string(),
        )
    })
}

/// Whether the preamble of `text` loads lyluatex: a `\usepackage` or
/// `\RequirePackage` outside a comment, the package alone or in a list.
fn loads_lyluatex(text: &str) -> bool {
    let preamble = text.split("\\begin{document}").next().unwrap_or_default();
    preamble.lines().map(uncommented).any(|line| {
        ["\\usepackage", "\\RequirePackage"].iter().any(|command| {
            line.match_indices(command).any(|(at, _)| {
                let rest = &line[at + command.len()..];
                let rest = rest.trim_start();
                let rest = match rest.strip_prefix('[') {
                    Some(options) => options.split_once(']').map_or("", |(_, after)| after),
                    None => rest,
                };
                rest.trim_start()
                    .strip_prefix('{')
                    .and_then(|names| names.split_once('}'))
                    .is_some_and(|(names, _)| {
                        names.split(',').any(|name| name.trim() == "lyluatex")
                    })
            })
        })
    })
}

/// `line` up to its first `%` that is not `\%`.
fn uncommented(line: &str) -> &str {
    let mut escaped = false;
    for (index, character) in line.char_indices() {
        match character {
            '%' if !escaped => return &line[..index],
            '\\' => escaped = !escaped,
            _ => escaped = false,
        }
    }
    line
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::TempDir;

    #[test]
    fn the_package_is_found_alone_with_options_and_in_a_list() {
        assert!(loads_lyluatex("\\usepackage{lyluatex}\n\\begin{document}"));
        assert!(loads_lyluatex("\\usepackage[program=/opt/homebrew/bin/lilypond]{lyluatex}"));
        assert!(loads_lyluatex("\\usepackage{graphicx, lyluatex}"));
        assert!(loads_lyluatex("\\RequirePackage [staffsize=17] {lyluatex}"));
    }

    #[test]
    fn a_comment_the_body_and_another_package_do_not_count() {
        assert!(!loads_lyluatex("% \\usepackage{lyluatex}\n\\begin{document}"));
        assert!(!loads_lyluatex("50\\% \\usepackage{lyluatexx}"));
        assert!(!loads_lyluatex("\\begin{document}\n\\usepackage{lyluatex}"));
        assert!(!loads_lyluatex("\\usepackage{lilypond-book}"));
    }

    #[test]
    fn only_a_trusted_project_typesets_with_full_shell_escape() {
        let root = TempDir::new("music-examples-trust");
        root.write("main.tex", "\\usepackage{lyluatex}\n\\begin{document}\n\\end{document}\n");
        root.write("plain.tex", "\\begin{document}\n\\end{document}\n");
        let mut manifest = project::default_manifest("paper");
        assert_eq!(shell_escape_arg(&root, &manifest, "main.tex"), None);
        manifest.trusted = true;
        assert_eq!(shell_escape_arg(&root, &manifest, "main.tex"), Some("-shell-escape"));
        assert_eq!(shell_escape_arg(&root, &manifest, "plain.tex"), None);
        assert_eq!(shell_escape_arg(&root, &manifest, "missing.tex"), None);
    }

    #[test]
    fn a_build_lyluatex_stopped_says_what_to_turn_on_or_install() {
        let log = "Module lyluatex Error: LilyPond could not be started.\n(lyluatex)             Please check that LuaLaTeX is started with the\n";
        let root = TempDir::new("music-examples-notice");
        assert!(not_engraved(&root, "Module lyluatex Warning: Found something").is_none());
        // No manifest reads as a project that has allowed nothing.
        assert_eq!(not_engraved(&root, log).unwrap().code, Some(UNTRUSTED));
        let mut manifest = project::default_manifest("paper");
        manifest.trusted = true;
        project::write_manifest(&root, &manifest).unwrap();
        let notice = not_engraved(&root, log).unwrap();
        assert_eq!((notice.code, notice.level.as_str()), (Some(NO_LILYPOND), "error"));
    }
}
