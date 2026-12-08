# Upstream

The Chicago music article is Lattice's own template, not a publisher's: a 12 pt `article` for writing about music in the humanities, with Chicago notes and a bibliography, numbered music examples, and music symbols in text.
Nothing it loads is bundled. A project gets these from TeX Live:

- `biblatex-chicago` (https://ctan.org/pkg/biblatex-chicago) with `biblatex` and the `biber` program, for the citations. The template uses its `notes` style, which most musicology journals ask for; `authordate` is one word away, as the header comment says.
- `musicography` (https://ctan.org/pkg/musicography) with the `musixtex-fonts` it draws accidentals and meters from.
- `lyluatex`, for the music examples engraved from LilyPond code in the paper.
- `newfloat` and `caption`, for the `example` float that numbers music examples apart from figures.
- TeX Gyre Termes (`tex-gyre`) through `fontspec`, `csquotes`, `setspace`, `microtype`, `geometry` and `hyperref`.

`tex_setup/basictex.sh` installs the ones BasicTeX's collections lack. It builds with LuaLaTeX.

`references.bib` is Lattice's own sample: four published sources, one of each kind the comments describe (a book, two journal articles, a score).

The music example in `main.tex` is an original three-bar phrase written for this template, as LilyPond code in a `lilypond` environment. `lyluatex` (https://ctan.org/pkg/lyluatex) hands it to LilyPond while LuaLaTeX runs, which needs LilyPond installed and the project's "Allow shell escape" setting on; until then the build stops with Lattice's notice saying so (`latex/build/music_examples.rs`).
