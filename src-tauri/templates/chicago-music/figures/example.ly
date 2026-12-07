\version "2.24.0"

% A music example. Edit it and save: Lattice engraves it again and the
% paper rebuilds. The staff size, the crop to the music and the missing
% tagline are Lattice's settings for examples; anything set here, in a
% \paper or \layout block, replaces them.

\new PianoStaff <<
  \new Staff \relative c'' {
    \time 3/4
    r4 bes2\pp~ | bes4 a2 | g2.\fermata \bar "|."
  }
  \new Staff \relative c {
    \clef bass
    <ees bes'>2.~ | q2 r4 | <c g'>2.\fermata
  }
>>
