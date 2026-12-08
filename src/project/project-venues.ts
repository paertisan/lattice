import type { ProjectVenue } from "../app-types";
import { featureOn } from "../platform/fork-features";

/**
 * The templates a new project starts from, by the names their venues go by in
 * every language. `edition` is the year the bundled style is for, and
 * `preprint` marks a template that starts in the style's non-anonymous
 * preprint mode. A thesis template has neither, nor do the IEEE and ACM
 * templates, which are named by their publisher and class and serve every
 * venue that publisher runs. `rebuttal` marks the venue's author-response
 * template, which shares the paper's label. The Chicago music article is
 * named by its citation package: it is a house style, not a venue's.
 */
export const PROJECT_VENUES: {
  id: ProjectVenue; label: string; edition?: string; preprint?: boolean; rebuttal?: boolean;
}[] = [
  { id: "neurips", label: "NeurIPS", edition: "2026", preprint: true },
  { id: "icml", label: "ICML", edition: "2026", preprint: true },
  { id: "iclr", label: "ICLR", edition: "2026" },
  // acl.sty is not versioned by year: every *ACL venue and ARR use it.
  { id: "acl", label: "ACL / ARR", preprint: true },
  { id: "cvpr", label: "CVPR", edition: "2027" },
  { id: "cvpr-rebuttal", label: "CVPR", edition: "2027", rebuttal: true },
  { id: "aaai", label: "AAAI", edition: "2027", preprint: true },
  { id: "ieee-conference", label: "IEEEtran" },
  { id: "ieee-journal", label: "IEEEtran" },
  { id: "acm", label: "acmart" },
  { id: "thuthesis", label: "ThuThesis" },
  { id: "ustcthesis", label: "ustcthesis" },
  { id: "chicago-music", label: "biblatex-chicago" },
];

/**
 * The templates the new-project dialog offers: every one, or with venue
 * templates switched off (platform/fork-features.ts) the music article alone.
 * The full list above still names the venue of a project made from any.
 */
export const offeredVenues = () => (featureOn("venueTemplates") ? PROJECT_VENUES : PROJECT_VENUES.filter(({ id }) => id === "chicago-music"));

/** The template a new project starts on, which must be one the dialog offers. */
export const defaultVenue = (): ProjectVenue => (featureOn("venueTemplates") ? "neurips" : "chicago-music");
