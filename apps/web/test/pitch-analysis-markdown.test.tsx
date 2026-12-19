import { describe, expect, test } from 'bun:test'
import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { PitchAIAnalysis } from '~/components/sections/projects/pitch/ai/pitch-ai-analysis'
import PitchAnalysisMarkdown from '~/components/sections/projects/pitch/ai/pitch-analysis-markdown'

const analysis =
	'## Recommendations\n\n**Budget** and ~~old goal~~.\n\n- [x] Explain the impact\n\n| Priority | Action |\n| --- | --- |\n| High | Add a budget |\n\nhttps://kindfi.org'

describe('pitch analysis deferred Markdown', () => {
	test('retains the existing GFM rendering options', () => {
		const html = renderToStaticMarkup(<PitchAnalysisMarkdown analysis={analysis} />)
		expect(html).toBe(
			renderToStaticMarkup(<ReactMarkdown remarkPlugins={[remarkGfm]}>{analysis}</ReactMarkdown>),
		)
		for (const markup of [
			'<h2>',
			'<table>',
			'<del>',
			'type="checkbox"',
			'href="https://kindfi.org"',
		]) {
			expect(html).toContain(markup)
		}
	})

	test('empty, loading and error states render without suspending on Markdown', () => {
		for (const status of ['idle', 'loading', 'error'] as const) {
			const html = renderToStaticMarkup(
				<PitchAIAnalysis
					analysis=""
					status={status}
					errorMessage="Try again later"
					onReset={() => {}}
				/>,
			)
			expect(html).not.toContain('Loading analysis…')
			if (status === 'loading') expect(html).toContain('Preparing analysis…')
			if (status === 'error') expect(html).toContain('Try again later')
		}
	})

	test('existing and streaming results render the same Markdown', async () => {
		for (const status of ['done', 'streaming'] as const) {
			const stream = await renderToReadableStream(
				<PitchAIAnalysis analysis={analysis} status={status} onReset={() => {}} />,
			)
			await stream.allReady
			const html = (await new Response(stream).text()).replaceAll('<!-- -->', '')
			expect(html).toContain(renderToStaticMarkup(<PitchAnalysisMarkdown analysis={analysis} />))
			if (status === 'done') expect(html).toContain('Copy result')
		}
	})
})
