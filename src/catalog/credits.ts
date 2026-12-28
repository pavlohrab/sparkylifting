import license from "./license.json";

export type Credit = {
  name: string;
  author: string;
  license: string;
  url: string;
  changes: string;
} & ({ licenseUrl: string } | { text: string });

export const CREDITS: readonly Credit[] = [
  {
    name: "Open Exercises Dataset",
    author: "Laurent Wu",
    license: "CC BY 4.0",
    url: "https://github.com/laurentwu/open-exercises-dataset",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    changes: "We changed some of the exercise data and made smaller animations and stills.",
  },
  {
    name: "SparkyFitness",
    author: "codewithcj",
    license: "SparkyFitness license",
    url: "https://github.com/CodeWithCJ/SparkyFitness",
    // The license asks for its full text in every copy of the app.
    text: license,
    changes: "We use its rules for the next weight.",
  },
];
