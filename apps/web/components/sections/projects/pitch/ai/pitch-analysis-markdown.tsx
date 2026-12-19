'use client'

import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

export default function PitchAnalysisMarkdown({ analysis }: { analysis: string }) {
	return <ReactMarkdown remarkPlugins={[remarkGfm]}>{analysis}</ReactMarkdown>
}
