//! Music examples: a LilyPond score as a figure's drawing (render.rs).

use super::render::{convert_args, failure_tail};
use super::*;
use crate::project::test_support::Fixture;
use std::ffi::OsString;

/// Stands in for LilyPond: writes the cropped page it would leave at `pdf`.
fn fake_lilypond(tool: Tool, _source: &Path, pdf: &Path, _page: u32) -> Result<(), String> {
    assert_eq!(tool, Tool::LilyPond);
    fs::write(pdf, "%PDF <</Type/Page/MediaBox [0 0 110 71]").unwrap();
    Ok(())
}

#[test]
fn a_score_is_an_example_and_a_file_it_includes_is_not() {
    assert_eq!(tool_for(Path::new("figures/opening.ly")), Some(Tool::LilyPond));
    assert_eq!(tool_for(Path::new("figures/OPENING.LY")), Some(Tool::LilyPond));
    // An `.ily` holds definitions for scores to include; it engraves nothing.
    assert_eq!(tool_for(Path::new("figures/motifs.ily")), None);
}

#[test]
fn lilypond_writes_into_the_scratch_folder_and_reads_beside_the_score() {
    let args = convert_args(
        Tool::LilyPond,
        Path::new("/p/figures/my ex.ly"),
        Path::new("/scratch/my_ex.pdf"),
        1,
    );
    assert_eq!(args.last().unwrap(), "/p/figures/my ex.ly");
    for expected in [
        "--pdf",
        "-dcrop",
        "-dno-point-and-click",
        "-dinclude-settings=/scratch/lattice-example.ily",
        "--include=/p/figures",
        "--output=/scratch/lilypond-output",
    ] {
        assert!(args.contains(&OsString::from(expected)), "{expected} in {args:?}");
    }
}

#[test]
fn a_score_named_like_an_option_reaches_lilypond_as_a_path() {
    let fixture = Fixture::project("lilypond-dash-name");
    fixture.write("figures/--output=x.ly", "{ c' }");
    let figure = figure_of(&fixture.root, "figures/--output=x.ly").unwrap();
    assert!(figure.source.is_absolute());
    let args = convert_args(Tool::LilyPond, &figure.source, Path::new("/s/x.pdf"), 1);
    assert_eq!(args.iter().filter(|arg| arg.to_string_lossy().starts_with("--output=")).count(), 1);
}

#[test]
fn makes_a_music_example_from_a_score() {
    let fixture = Fixture::project("lilypond-convert");
    fixture.write("figures/opening.ly", "{ c' }");
    let figure = convert(&fixture.root, "figures/opening.ly", &fake_lilypond).unwrap();
    assert_eq!((figure.directory.as_str(), figure.entry.as_str()), ("figures", "opening.tex"));
    assert_eq!(figure.packages, ["graphicx"]);
    let entry = fixture.read("figures/opening.tex");
    assert!(entry.starts_with("% editable-figure source: opening.ly\n"), "{entry}");
    // Its natural size where it fits the line, the line's width where it does not.
    assert!(entry.contains(
        "\\ifdim 110bp>\\figuremaxwidth\\includegraphics[width=\\figuremaxwidth]{opening.pdf}\\else\\includegraphics{opening.pdf}\\fi"
    ), "{entry}");
    assert!(fixture.path("figures/opening.pdf").is_file());
    // Saved again, the score renders over its own example and nothing else.
    assert_eq!(
        refresh(&fixture.root, "figures/opening.ly", &fake_lilypond),
        Ok(FigureRefresh::Rendered)
    );
    assert_eq!(fixture.read("figures/opening.ly"), "{ c' }");
    assert_eq!(fs::read_dir(fixture.path("figures")).unwrap().count(), 3);
}

#[test]
fn a_score_someone_else_changed_waits_for_a_yes() {
    let fixture = Fixture::project("lilypond-consent");
    fixture.write("figures/opening.ly", "{ c' }");
    fixture.write("figures/opening.tex", "% editable-figure source: opening.ly\nx\n");
    // A score can hold Scheme, so one that arrived with the project is never
    // run because it changed: not here, where nobody has rendered it.
    assert!(matches!(
        prepare(&fixture.root, "figures/opening.ly", true, &fake_lilypond),
        Ok(RefreshPlan::AwaitingConsent)
    ));
}

#[test]
fn a_failed_score_reports_its_errors_by_line() {
    let detail = "Processing `/p/figures/a b.ly'\nParsing...\n\
        /p/figures/a b.ly:2:6: error: unknown command: `\\foo'\n{ c4 \n     \\foo }\n\
        fatal error: failed files: \"/p/figures/a b.ly\"\n";
    assert_eq!(
        failure_tail(Tool::LilyPond, Path::new("/p/figures/a b.ly"), detail),
        "a b.ly:2:6: error: unknown command: `\\foo'"
    );
    // With no such line, the end of what it said, as for the other programs.
    assert_eq!(failure_tail(Tool::LilyPond, Path::new("/p/a.ly"), "one\ntwo\n"), "two one");
    assert_eq!(
        failure_tail(Tool::DrawIo, Path::new("/p/a.drawio"), "x: error: y\nz\n"),
        "z x: error: y"
    );
}

#[test]
fn the_bundled_music_example_is_the_figure_lattice_would_make_of_its_score() {
    // The Chicago music template ships its example engraved (project/create.rs).
    // Its entry is what `convert` writes for that PDF, so the first save of the
    // score replaces the example's own files rather than making a second figure.
    let pdf = include_bytes!("../../../../templates/chicago-music/figures/example.pdf");
    let entry = include_str!("../../../../templates/chicago-music/figures/example.tex");
    let natural = pdf_size(pdf);
    assert!(natural.is_some(), "the cropped page's size is read from the PDF");
    assert_eq!(entry, entry_text(Tool::LilyPond, "example.ly", "figures", "example", "", natural));

    let fixture = Fixture::project("lilypond-bundled-example");
    fixture.write("figures/example.ly", "{ c' }");
    fixture.write("figures/example.tex", entry);
    fs::write(fixture.path("figures/example.pdf"), pdf).unwrap();
    let figure = figure_of(&fixture.root, "figures/example.ly").unwrap();
    assert!(figure.ours);
    assert_eq!(figure.stem, "example");
}

/// The whole way through the installed program, which the other tests stand in for.
#[test]
#[ignore = "requires LilyPond at one of its install locations"]
fn engraves_a_score_with_the_installed_lilypond() {
    let fixture = Fixture::project("lilypond-installed");
    fixture.write("figures/motifs.ily", "motif = { c'4 d' e' }\n");
    fixture.write(
        "figures/opening phrase.ly",
        "\\version \"2.24.0\"\n\\include \"motifs.ily\"\n{ \\motif }\n",
    );
    let figure = make_editable_figure(&fixture.root, "figures/opening phrase.ly").unwrap();
    assert_eq!(figure.entry, "opening_phrase.tex");
    let pdf = fs::read(fixture.path("figures/opening_phrase.pdf")).unwrap();
    assert!(pdf.starts_with(b"%PDF-"));
    // Cropped to three notes, not a page, with no tagline below them; and
    // measured, so the entry can hold it to the line.
    let size = pdf_size(&pdf).expect("LilyPond writes the page box plainly");
    assert!(size.width < 200.0 && size.height < 60.0, "{size:?}");
    assert!(fixture.read("figures/opening_phrase.tex").contains("\\figuremaxwidth"));
    // Nothing else LilyPond wrote (its uncropped page, a PNG, the settings) came along.
    let mut names: Vec<String> = fs::read_dir(fixture.path("figures"))
        .unwrap()
        .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    names.sort();
    assert_eq!(
        names,
        ["motifs.ily", "opening phrase.ly", "opening_phrase.pdf", "opening_phrase.tex"]
    );
    // A mistake in a score is told by its line and column.
    fixture.write("figures/bad.ly", "\\version \"2.24.0\"\n{ c'4 \\nosuchcommand }\n");
    let error = make_editable_figure(&fixture.root, "figures/bad.ly").unwrap_err();
    assert!(error.starts_with("LilyPond could not convert the figure. bad.ly:2:"), "{error}");
    assert!(!fixture.path("figures/bad.pdf").exists() && !fixture.path("figures/bad.tex").exists());
}
