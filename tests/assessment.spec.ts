import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { STORAGE_KEY } from '../src/model'
import type { Library } from '../src/model'

async function setup(page: Page, mode: 'Quiz' | 'Test', count: number) {
  await page.goto('/')
  await page.getByText(mode, { exact: true }).click()
  const panel = page.getByRole('region', { name: mode, exact: true })
  await panel.getByLabel('Shuffle questions').uncheck()
  await panel.getByLabel('Number of questions').fill(String(count))
  return panel
}

test('quiz grades immediately, retries only misses and saves both scores', async ({ page }) => {
  const quiz = await setup(page, 'Quiz', 2)
  await quiz.getByRole('button', { name: 'Start quiz' }).click()
  await expect(quiz.getByRole('heading')).toContainText('Japan')
  await quiz.getByRole('button', { name: 'Tokyo' }).click()
  await expect(quiz.getByRole('status')).toHaveText('Correct')
  await expect(quiz.getByRole('button', { name: 'Tokyo' })).toBeDisabled()
  await quiz.getByRole('button', { name: 'Next question' }).click()
  const choices = quiz.getByRole('group', { name: /France/ }).getByRole('button')
  await expect(choices).toHaveCount(4)
  await choices.filter({ hasNotText: 'Paris' }).first().click()
  await expect(quiz.getByRole('status')).toContainText('Incorrect')
  await expect(quiz.getByRole('status')).toContainText('Paris')
  await quiz.getByRole('button', { name: 'See results' }).click()
  await expect(quiz.getByRole('status')).toContainText('1 of 2 correct')
  await quiz.getByRole('button', { name: 'Retry missed (1)' }).click()
  await expect(quiz.getByText('Question 1 of 1')).toBeVisible()
  await expect(quiz.getByRole('heading')).toContainText('France')
  await quiz.getByRole('button', { name: 'Paris' }).click()
  await quiz.getByRole('button', { name: 'See results' }).click()
  await expect(quiz.getByRole('status')).toContainText('100%')
  await expect(quiz.getByRole('button', { name: /Retry missed/ })).toHaveCount(0)
  await page.reload()
  const results = await page.evaluate(key => {
    const library: Library = JSON.parse(localStorage.getItem(key)!)
    return library.results.map(({ mode, total, correct }) => ({ mode, total, correct }))
  }, STORAGE_KEY)
  expect(results).toHaveLength(2)
  expect(results).toEqual(expect.arrayContaining([
    { mode: 'quiz', total: 2, correct: 1 },
    { mode: 'quiz', total: 1, correct: 1 },
  ]))
})

test('test keeps edits across questions and reveals grades only on submission', async ({ page }) => {
  const exam = await setup(page, 'Test', 2)
  await exam.getByRole('radio', { name: 'Mixed' }).check()
  await exam.getByRole('button', { name: 'Start test' }).click()
  const next = exam.getByRole('button', { name: 'Next question' })
  await expect(next).toBeDisabled()
  await exam.getByRole('group').getByRole('button').filter({ hasNotText: 'Tokyo' }).first().click()
  await expect(exam.getByRole('status')).toBeEmpty()
  await next.click()
  const written = exam.getByRole('textbox', { name: 'Your answer' })
  const submit = exam.getByRole('button', { name: 'Submit test' })
  await written.fill('  ')
  await expect(submit).toBeDisabled()
  await written.fill('  PARIS ')
  await exam.getByRole('button', { name: 'Previous' }).click()
  await expect(exam.getByRole('group').getByRole('button', { pressed: true })).toHaveCount(1)
  await exam.getByRole('button', { name: 'Tokyo' }).click()
  await expect(exam.getByRole('status')).toBeEmpty()
  await next.click()
  await expect(written).toHaveValue('  PARIS ')
  await expect(exam.getByRole('status')).toBeEmpty()
  await submit.click()
  await expect(exam.getByRole('status')).toContainText('2 of 2 correct')
  await expect(exam.getByRole('listitem')).toHaveCount(2)
})

test('reverse written quiz accepts Enter and a skipped question counts as missed', async ({ page }) => {
  const quiz = await setup(page, 'Quiz', 2)
  await quiz.getByRole('radio', { name: 'Written' }).check()
  await quiz.getByLabel('Show backs first').check()
  await quiz.getByRole('button', { name: 'Start quiz' }).click()
  await expect(quiz.getByRole('heading')).toHaveText('Tokyo')
  const written = quiz.getByRole('textbox', { name: 'Your answer' })
  await written.fill('What is the capital of Japan?')
  await written.press('Enter')
  await expect(quiz.getByRole('status')).toHaveText('Correct')
  await quiz.getByRole('button', { name: 'Next question' }).click()
  await expect(written).toHaveValue('')
  await quiz.getByRole('button', { name: 'I don’t know' }).click()
  await expect(quiz.getByRole('status')).toContainText('Skipped')
  await expect(quiz.getByRole('status')).toContainText('What is the capital of France?')
  await quiz.getByRole('button', { name: 'See results' }).click()
  await expect(quiz.getByRole('status')).toContainText('50%')
  await quiz.getByRole('button', { name: 'New quiz' }).click()
  await expect(quiz.getByRole('heading', { name: 'Set up your quiz' })).toBeVisible()
})
