export const exerciseDemo = {
  schemaVersion: 1,
  book: {
    bookId: "demo-everyday",
    title: "原创章末练习示例",
    sourceLanguage: "zh",
    targetLanguage: "de",
    contentVersion: "1",
  },
  chapters: [
    { chapterId: "demo-everyday:hello", title: "示例章节", orderKey: "01" },
  ],
  entries: [
    {
      entryId: "demo-everyday:word",
      orderKey: "01",
      expression: "das Wasser",
      gloss: "水",
    },
  ],
  exerciseSets: [
    {
      setId: "demo-choices",
      title: "选择题",
      chapterId: "demo-everyday:hello",
      items: [
        {
          exerciseId: "demo-everyday:exercise-c1",
          number: 1,
          kind: "choice",
          prompt: "Mia trinkt _____ Tee.",
          options: { A: "warme", B: "warmen", C: "warmem", D: "warmer" },
          answers: ["B"],
          sourceRef: { printedPage: 4 },
          answerRef: { printedPage: 9 },
        },
      ],
    },
    {
      setId: "demo-blanks",
      title: "填空题",
      chapterId: "demo-everyday:hello",
      items: [
        {
          exerciseId: "demo-everyday:exercise-b1",
          number: 1,
          kind: "blank",
          prompt: "Noah _____ morgen wieder.",
          answers: ["kommt", "erscheint"],
          sourceRef: { printedPage: 5 },
          answerRef: { printedPage: 9 },
        },
      ],
    },
  ],
};
