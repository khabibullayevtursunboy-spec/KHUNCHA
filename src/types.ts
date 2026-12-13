export type ParsedQuestion = {
  questionType: 'single_choice';
  questionText: string;
  points: number;
  correctTextAnswer: string;
  options: Array<{ optionText: string; isCorrect: boolean }>;
};

export type ParseResult = {
  title: string;
  questions: ParsedQuestion[];
  warnings: string[];
};
