//! Running the installed drawing program. A drawing can come from anywhere
//! (a paste, a drop, a collaborator's push), so the program is found only at
//! its standard install location, gets its arguments without a shell, writes
//! only into a private scratch folder, and is stopped with everything it
//! started when it takes too long. What a drawing may make the program read
//! is svg_links.rs.
//!
//! LilyPond is the third program, for music examples kept as a `.ly` file. Its
//! input is a program rather than a drawing: a score can hold Scheme, and
//! LilyPond has had no safe mode since 2.23. The limits above hold all the
//! same, and the line that keeps a score someone else wrote from running
//! unasked is the one in figure_converters.rs (`may_render_unattended`).

use crate::commands::{
    host_environment, in_new_process_group, signal_process_group, track_process_group, KILL_SIGNAL,
};
use crate::util::err;
use std::ffi::OsString;
use std::io::{self, Read};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

const CONVERT_TIMEOUT: Duration = Duration::from_secs(90);
/// What of the program's complaints is kept for the error message.
const MAX_STDERR_BYTES: u64 = 64 * 1024;

/// One conversion at a time: a pull that changes many drawings queues them
/// instead of starting a program for each at once.
pub(super) static CONVERTING: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) enum Tool {
    Inkscape,
    DrawIo,
    LilyPond,
}

impl Tool {
    pub(super) fn name(self) -> &'static str {
        match self {
            Tool::Inkscape => "Inkscape",
            Tool::DrawIo => "draw.io",
            Tool::LilyPond => "LilyPond",
        }
    }
}

/// What LilyPond writes under, in the scratch folder: a fixed name, since
/// LilyPond adds its own endings (`.pdf`, `.cropped.pdf`) to whatever it is given.
const LILYPOND_OUTPUT: &str = "lilypond-output";
/// The settings every music example starts from, written beside the output and
/// read before the score, so anything the score sets itself wins.
const LILYPOND_SETTINGS_NAME: &str = "lattice-example.ily";
/// An example is set like an excerpt in running text, not like a part on a
/// stand: a smaller staff, no first-line indent, no page number or tagline, a
/// short last line left short, and a page as tall as the music so an example
/// of several systems stays one image. The line is a letter page less one-inch
/// margins; `-dcrop` trims the rest.
const LILYPOND_SETTINGS: &str = "#(set-global-staff-size 17)
\\header { tagline = ##f }
\\paper {
  indent = 0
  line-width = 6.5\\in
  ragged-last = ##t
  page-breaking = #ly:one-page-breaking
  print-page-number = ##f
}
";

pub(super) fn tool_for(source: &Path) -> Option<Tool> {
    match source.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "svg" => Some(Tool::Inkscape),
        "drawio" | "dio" => Some(Tool::DrawIo),
        "ly" => Some(Tool::LilyPond),
        _ => None,
    }
}

/// Absolute, fixed places only: never `PATH`, never anything a project names.
fn install_locations(tool: Tool) -> &'static [&'static str] {
    match tool {
        Tool::Inkscape => &[
            "/Applications/Inkscape.app/Contents/MacOS/inkscape",
            "/usr/bin/inkscape",
            "/usr/local/bin/inkscape",
            r"C:\Program Files\Inkscape\bin\inkscape.exe",
        ],
        Tool::DrawIo => &[
            "/Applications/draw.io.app/Contents/MacOS/draw.io",
            "/usr/bin/drawio",
            "/opt/drawio/drawio",
            r"C:\Program Files\draw.io\draw.io.exe",
        ],
        // Homebrew on Apple silicon and on Intel, MacPorts, a Linux package,
        // and the application bundle LilyPond shipped before 2.24.
        Tool::LilyPond => &[
            "/opt/homebrew/bin/lilypond",
            "/usr/local/bin/lilypond",
            "/opt/local/bin/lilypond",
            "/usr/bin/lilypond",
            "/Applications/LilyPond.app/Contents/Resources/bin/lilypond",
            r"C:\Program Files\LilyPond\bin\lilypond.exe",
            r"C:\Program Files (x86)\LilyPond\usr\bin\lilypond.exe",
        ],
    }
}

pub(super) fn find_tool(tool: Tool) -> Result<PathBuf, String> {
    install_locations(tool)
        .iter()
        .map(PathBuf::from)
        .find(|path| path.is_absolute() && path.is_file())
        .ok_or_else(|| format!("Install {} to update this figure.", tool.name()))
}

/// Each path is one argument and absolute, so a file named `-x.svg` stays a
/// file name; the page is a number.
pub(super) fn convert_args(tool: Tool, source: &Path, pdf: &Path, page: u32) -> Vec<OsString> {
    let mut args: Vec<OsString> = Vec::new();
    match tool {
        Tool::Inkscape => {
            args.push(source.into());
            args.push("--export-type=pdf".into());
            args.push("--export-latex".into());
            // The drawing itself, not the whole page it sits on.
            args.push("--export-area-drawing".into());
            let mut output = OsString::from("--export-filename=");
            output.push(pdf);
            args.push(output);
        }
        Tool::DrawIo => {
            for flag in ["-x", "-f", "pdf", "--crop", "-o"] {
                args.push(flag.into());
            }
            args.push(pdf.into());
            args.push("-p".into());
            args.push(page.to_string().into());
            args.push(source.into());
        }
        Tool::LilyPond => {
            let scratch = pdf.parent().unwrap_or(pdf);
            // The music, not the page it sits on; and no link from every note
            // back to a path on this computer.
            for flag in ["--pdf", "-dcrop", "-dno-point-and-click"] {
                args.push(flag.into());
            }
            let mut settings = OsString::from("-dinclude-settings=");
            settings.push(scratch.join(LILYPOND_SETTINGS_NAME));
            args.push(settings);
            // The program runs in the scratch folder, so the score's own
            // folder is named for the files it includes.
            if let Some(folder) = source.parent() {
                let mut include = OsString::from("--include=");
                include.push(folder);
                args.push(include);
            }
            let mut output = OsString::from("--output=");
            output.push(scratch.join(LILYPOND_OUTPUT));
            args.push(output);
            args.push(source.into());
        }
    }
    args
}

/// What is told of a failed conversion. The other programs say what went wrong
/// last; LilyPond says it first, as `file:line:column: error: …` lines, and
/// ends with advice about `convert-ly`. The score's folder is left out: the
/// line and column are what the writer needs.
pub(super) fn failure_tail(tool: Tool, source: &Path, detail: &str) -> String {
    if tool == Tool::LilyPond {
        let folder =
            source.parent().map(|folder| format!("{}/", folder.display())).unwrap_or_default();
        let errors: Vec<String> = detail
            .lines()
            .filter(|line| line.contains(": error: "))
            .take(3)
            .map(|line| line.trim().replace(&folder, ""))
            .collect();
        if !errors.is_empty() {
            return errors.join(" ");
        }
    }
    detail.lines().rev().take(4).collect::<Vec<_>>().join(" ")
}

/// Runs `program` in `scratch` until it ends or `timeout` passes (`slow` is
/// then the error), and gives whether it succeeded with what it wrote to
/// stderr. The caller holds `CONVERTING`.
pub(super) fn run_program(
    program: &Path, args: Vec<OsString>, scratch: &Path, timeout: Duration, slow: &str,
) -> Result<(bool, String), String> {
    let mut command = Command::new(program);
    host_environment(&mut command)
        .args(args)
        // Anything the program writes beside its output stays in the scratch folder.
        .current_dir(scratch)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    // Its own group, so a timeout also stops what it started (draw.io's helpers).
    in_new_process_group(&mut command);
    let mut child = command.spawn().map_err(err)?;
    let _group = track_process_group(&mut child).map_err(err)?;
    let stderr = child.stderr.take();
    let reader = std::thread::spawn(move || {
        let mut kept = Vec::new();
        if let Some(mut stream) = stderr {
            let _ = (&mut stream).take(MAX_STDERR_BYTES).read_to_end(&mut kept);
            // Keep draining so the program never blocks on a full pipe.
            let _ = io::copy(&mut stream, &mut io::sink());
        }
        String::from_utf8_lossy(&kept).into_owned()
    });
    let started = Instant::now();
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break Ok(status),
            Ok(None) if started.elapsed() <= timeout => {
                std::thread::sleep(Duration::from_millis(40))
            }
            Ok(None) => break Err(slow.to_string()),
            Err(error) => break Err(err(error)),
        }
    };
    // Whatever is left of the group goes too, which also closes the pipe.
    signal_process_group(child.id(), KILL_SIGNAL);
    let _ = child.kill();
    let _ = child.wait();
    let detail = reader.join().unwrap_or_default();
    Ok((status?.success(), detail))
}

/// Renders `source` to `pdf` (in a scratch folder) with the installed program.
pub(super) fn run_tool(tool: Tool, source: &Path, pdf: &Path, page: u32) -> Result<(), String> {
    // Absolute, so neither can be read as an option (`safe_path` and the scratch folder give these).
    debug_assert!(source.is_absolute() && pdf.is_absolute());
    let program = find_tool(tool)?;
    let _turn = CONVERTING.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let scratch = pdf.parent().unwrap_or(pdf);
    if tool == Tool::LilyPond {
        std::fs::write(scratch.join(LILYPOND_SETTINGS_NAME), LILYPOND_SETTINGS).map_err(err)?;
    }
    let slow = format!("{} took too long to convert the figure.", tool.name());
    let (succeeded, detail) = run_program(
        &program,
        convert_args(tool, source, pdf, page),
        scratch,
        CONVERT_TIMEOUT,
        &slow,
    )?;
    if tool == Tool::LilyPond && succeeded {
        // The cropped copy is the figure. A file already at `pdf` would be
        // someone else's, and the scratch folder is new, so there is none.
        let cropped = scratch.join(format!("{LILYPOND_OUTPUT}.cropped.pdf"));
        let _ = std::fs::rename(cropped, pdf);
    }
    if succeeded && pdf.is_file() {
        return Ok(());
    }
    let tail = failure_tail(tool, source, &detail);
    Err(format!("{} could not convert the figure. {tail}", tool.name()))
}
