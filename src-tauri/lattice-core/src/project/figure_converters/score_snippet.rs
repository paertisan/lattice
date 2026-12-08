//! A music example written inside the paper, engraved for the editor to draw.
//!
//! lyluatex sets a `lilypond` environment by running LilyPond during the
//! build. The editor shows the same example while it is being written, so it
//! hands the snippet here as a whole LilyPond file and gets one SVG back, the
//! music cropped to itself, with every glyph drawn as a path (the Cairo
//! backend), so it reads the same on a computer without LilyPond's fonts.
//!
//! A score is a program: it can hold Scheme, and LilyPond has no safe mode.
//! The build runs these scores only in a project that allows shell escape,
//! and so does this: an example in a project that does not is left unengraved.

use super::render::{find_tool, run_program, Tool, CONVERTING};
use super::{read_manifest, safe_path, Scratch};
use crate::util::err;
use serde::Serialize;
use std::collections::VecDeque;
use std::ffi::OsString;
use std::path::Path;
use std::sync::Mutex;
use std::time::Duration;

const MAX_SOURCE_BYTES: usize = 256 * 1024;
const MAX_SVG_BYTES: u64 = 4 * 1024 * 1024;
/// An example is a few bars; one that takes longer than this is not waited for.
const ENGRAVE_TIMEOUT: Duration = Duration::from_secs(20);
const SCORE_FILE: &str = "score.ly";
/// Examples engraved lately, newest last: a paper's examples as they scroll past.
const KEPT: usize = 64;

static ENGRAVED: Mutex<VecDeque<(String, String)>> = Mutex::new(VecDeque::new());

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum ScoreSnippet {
    Engraved {
        svg: String,
    },
    /// LilyPond's first complaint, by the line and column of the text it was given.
    Failed {
        message: String,
        line: Option<u32>,
        column: Option<u32>,
    },
    /// The project does not allow shell escape, so nothing was run.
    Untrusted,
    /// LilyPond is not installed here.
    Missing,
}

/// LilyPond's first error in `detail`: `…/score.ly:3:14: error: syntax error, …`.
fn first_error(detail: &str) -> ScoreSnippet {
    let complaint = detail.lines().find_map(|line| {
        let (place, message) = line.split_once(": error: ")?;
        Some((place, message.trim().to_string()))
    });
    let Some((place, message)) = complaint else {
        let tail = detail.lines().rev().find(|line| !line.trim().is_empty()).unwrap_or("").trim();
        return ScoreSnippet::Failed { message: tail.to_string(), line: None, column: None };
    };
    let position = place.rsplit_once(SCORE_FILE).map(|(_, rest)| rest).unwrap_or("");
    let mut numbers = position.split(':').filter_map(|part| part.trim().parse::<u32>().ok());
    ScoreSnippet::Failed { message, line: numbers.next(), column: numbers.next() }
}

fn remembered(key: &str) -> Option<String> {
    let mut kept = ENGRAVED.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let at = kept.iter().position(|(source, _)| source == key)?;
    let found = kept.remove(at)?;
    let svg = found.1.clone();
    kept.push_back(found);
    Some(svg)
}

fn remember(key: String, svg: &str) {
    let mut kept = ENGRAVED.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    kept.push_back((key, svg.to_string()));
    while kept.len() > KEPT {
        kept.pop_front();
    }
}

/// Engraves `source`, a whole LilyPond file, for the project at `root`. Files
/// it includes are looked for in `folder` (the document's, inside the project)
/// and in the project's root, as the build finds them.
pub fn engrave_score_snippet(
    root: &Path, source: &str, folder: &str,
) -> Result<ScoreSnippet, String> {
    if source.len() > MAX_SOURCE_BYTES {
        return Err("The music example is too long to engrave here.".into());
    }
    if !read_manifest(root).is_ok_and(|manifest| manifest.trusted) {
        return Ok(ScoreSnippet::Untrusted);
    }
    let Ok(program) = find_tool(Tool::LilyPond) else {
        return Ok(ScoreSnippet::Missing);
    };
    // What an included file holds can change under the same text, so only a
    // score that stands alone is answered from memory.
    let key = (!source.contains("\\include")).then(|| format!("{folder}\u{0}{source}"));
    if let Some(svg) = key.as_deref().and_then(remembered) {
        return Ok(ScoreSnippet::Engraved { svg });
    }
    let scratch = Scratch::new()?;
    let score = scratch.0.join(SCORE_FILE);
    std::fs::write(&score, source).map_err(err)?;
    let mut args: Vec<OsString> =
        ["-dbackend=cairo", "--svg", "-dcrop", "-dno-point-and-click"].map(OsString::from).into();
    let document_folder = safe_path(root, folder).ok().filter(|path| path.is_dir());
    for include in document_folder.iter().map(|path| path.as_path()).chain([root]) {
        let mut flag = OsString::from("--include=");
        flag.push(include);
        args.push(flag);
    }
    let mut output = OsString::from("--output=");
    output.push(scratch.0.join("score"));
    args.push(output);
    args.push(score.into());
    let (succeeded, detail) = {
        let _turn = CONVERTING.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        run_program(
            &program,
            args,
            &scratch.0,
            ENGRAVE_TIMEOUT,
            "LilyPond took too long to engrave the example.",
        )?
    };
    let svg = ["score.cropped.svg", "score.svg"].iter().find_map(|name| {
        let path = scratch.0.join(name);
        let size = std::fs::metadata(&path).ok()?.len();
        (size > 0 && size <= MAX_SVG_BYTES).then(|| std::fs::read_to_string(path).ok()).flatten()
    });
    match svg {
        Some(svg) if succeeded => {
            if let Some(key) = key {
                remember(key, &svg);
            }
            Ok(ScoreSnippet::Engraved { svg })
        }
        _ => Ok(first_error(&detail)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::project::test_support::Fixture;

    #[test]
    fn reads_the_first_complaint_with_its_place() {
        let detail = "Processing `/tmp/x/score.ly'\nParsing...\n/tmp/x/score.ly:7:12: error: syntax error, unexpected '}'\n  c4 d }\n/tmp/x/score.ly:9:1: error: second\nfatal error: failed files: \"score.ly\"\n";
        assert_eq!(
            first_error(detail),
            ScoreSnippet::Failed {
                message: "syntax error, unexpected '}'".into(),
                line: Some(7),
                column: Some(12)
            }
        );
        // A complaint with no place still says something.
        assert_eq!(
            first_error("warning: x\nfatal error: no such file\n\n"),
            ScoreSnippet::Failed {
                message: "fatal error: no such file".into(),
                line: None,
                column: None
            }
        );
    }

    #[test]
    fn runs_nothing_in_a_project_that_does_not_allow_shell_escape() {
        let fixture = Fixture::folder("score-snippet-untrusted", "paper");
        assert_eq!(
            engrave_score_snippet(&fixture.root, "{ c'4 }", ""),
            Ok(ScoreSnippet::Untrusted)
        );
        assert!(
            engrave_score_snippet(&fixture.root, &"c".repeat(MAX_SOURCE_BYTES + 1), "").is_err()
        );
    }

    /// The whole way through the installed program: an example as the editor
    /// sends it, with the house style it includes from the project.
    #[test]
    #[ignore = "requires LilyPond at one of its install locations"]
    fn engraves_an_example_with_the_installed_lilypond() {
        let fixture = Fixture::project("score-snippet-installed");
        let mut manifest = crate::project::read_manifest(&fixture.root).unwrap();
        manifest.trusted = true;
        crate::project::write_manifest(&fixture.root, &manifest).unwrap();
        fixture.write("figures/common.ily", "\\language \"english\"\nmotif = { af'4 ds''4 }\n");
        let head =
            "\\version \"2.18.2\"\n#(set-global-staff-size 18.00)\n\\header { tagline = ##f }\n";
        let source = format!("{head}\\include \"figures/common.ily\"\n\\score {{ \\motif }}\n");
        match engrave_score_snippet(&fixture.root, &source, "").unwrap() {
            ScoreSnippet::Engraved { svg } => assert!(svg.contains("<svg"), "{svg}"),
            other => panic!("{other:?}"),
        }
        // What LilyPond cannot read is named by the line of the file it was sent.
        let broken = format!("{head}{{ c'4 \\nosuchcommand }}\n");
        match engrave_score_snippet(&fixture.root, &broken, "").unwrap() {
            ScoreSnippet::Failed { line, .. } => assert_eq!(line, Some(4)),
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn keeps_what_it_engraved_newest_last() {
        for index in 0..(KEPT + 3) {
            remember(format!("kept-{index}"), "<svg/>");
        }
        assert_eq!(remembered("kept-0"), None);
        assert_eq!(remembered(&format!("kept-{}", KEPT + 2)).as_deref(), Some("<svg/>"));
    }
}
