import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';
import { writePlan } from './write-plan';
export default class PlanReporter implements Reporter {
  rows = new Map<
    string,
    { id: string; project: string; status: string; duration: number; error: string }
  >();
  onTestEnd(test: TestCase, result: TestResult) {
    const id = test.title.match(/^(?:UI|API)-\d+/)?.[0];
    if (!id) throw new Error(`Missing test-plan ID: ${test.title}`);
    const project = test.parent.project()?.name ?? '';
    this.rows.set(`${id}/${project}`, {
      id,
      project,
      status: result.status,
      duration: result.duration,
      error: result.errors.map((e) => e.message ?? '').join('\n'),
    });
  }
  onEnd(result: FullResult) {
    writePlan([...this.rows.values()], result.status);
  }
}
