export type Credit = {
  name: string;
  author: string;
  license: string;
  url: string;
  licenseUrl: string;
  changes: string;
};

export const CREDITS: readonly Credit[] = [
  {
    name: "Open Exercises Dataset",
    author: "Laurent Wu",
    license: "CC BY 4.0",
    url: "https://github.com/laurentwu/open-exercises-dataset",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    changes: "We changed some of the exercise data and made smaller animations and stills.",
  },
];
