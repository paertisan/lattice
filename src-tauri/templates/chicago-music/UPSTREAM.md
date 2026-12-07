# Upstream

The Chicago music article is Lattice's own template, not a publisher's: a 12 pt `article` for writing about music in the humanities, with Chicago notes and a bibliography, numbered music examples, and music symbols in text.
Nothing it loads is bundled. A project gets these from TeX Live:

- `biblatex-chicago` (https://ctan.org/pkg/biblatex-chicago) with `biblatex` and the `biber` program, for the citations. The template uses its `notes` style, which most musicology journals ask for; `authordate` is one word away, as the header comment says.
- `musicography` (https://ctan.org/pkg/musicography) with the `musixtex-fonts` it draws accidentals and meters from.
- `newfloat` and `caption`, for the `example` float that numbers music examples apart from figures.
- TeX Gyre Termes (`tex-gyre`) through `fontspec`, `csquotes`, `setspace`, `microtype`, `geometry` and `hyperref`.

`tex_setup/basictex.sh` installs the ones BasicTeX's collections lack. It builds with LuaLaTeX.

`references.bib` is Lattice's own sample: four published sources, one of each kind the comments describe (a book, two journal articles, a score).

`figures/example.ly` is an original three-bar phrase written for this template. `figures/example.pdf` is that score engraved by LilyPond 2.26.0 with the arguments and settings `project/figure_converters/render.rs` gives it, and `figures/example.tex` is the entry `project/figure_converters.rs` writes for that PDF. To change the example, edit the score, run "Use as music example" on it in a project, and copy the three files back; `the_bundled_music_example_is_the_figure_lattice_would_make_of_its_score` fails if the entry and the PDF fall out of step.
