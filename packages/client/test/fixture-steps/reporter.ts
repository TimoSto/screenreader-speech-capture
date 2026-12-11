// Writes the steps of each test, with their locations and the test's errors, to `STEPS_REPORT` as
// JSON, for `fixture-steps.test.ts`.
import { writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import type { Location, Reporter, TestCase, TestResult, TestStep } from '@playwright/test/reporter';

export interface ReportedStep {
  title: string;
  at: string | undefined;
  error: boolean;
  steps: ReportedStep[];
}

export interface ReportedTest {
  title: string;
  status: string;
  steps: ReportedStep[];
  errorsAt: (string | undefined)[];
}

const at = (location: Location | undefined) =>
  location === undefined ? undefined : `${basename(location.file)}:${location.line}`;

const stepsOf = (steps: TestStep[]): ReportedStep[] =>
  steps
    .filter((step) => step.category === 'test.step')
    .map((step) => ({
      title: step.title,
      at: at(step.location),
      error: step.error !== undefined,
      steps: stepsOf(step.steps),
    }));

export default class StepsReporter implements Reporter {
  readonly #tests: ReportedTest[] = [];

  onTestEnd(test: TestCase, result: TestResult): void {
    this.#tests.push({
      title: test.title,
      status: result.status,
      steps: stepsOf(result.steps),
      errorsAt: result.errors.map((error) => at(error.location)),
    });
  }

  onEnd(): void {
    writeFileSync(process.env.STEPS_REPORT ?? '', JSON.stringify(this.#tests));
  }
}
