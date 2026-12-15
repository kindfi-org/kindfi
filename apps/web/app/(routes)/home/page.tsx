import type { Metadata } from 'next'
import { Suspense } from 'react'
import { HomeDashboard } from '~/components/pages/home'
import { Hero } from '~/components/sections/home/hero'
import { HighlightedProjectsFallback } from '~/components/sections/home/highlighted-projects'
import { HighlightedProjectsHydration } from '~/components/sections/home/highlighted-projects-hydration'

export const metadata: Metadata = {
	title: 'KindFi | Community crowdfunding in Latin America',
	description:
		'Find and support community-led projects across Latin America. Track their milestones and see how contributions are put to work.',
	keywords: [
		'crypto crowdfunding',
		'social impact',
		'blockchain donations',
		'Stellar network',
		'Web3 philanthropy',
		'NGO funding',
		'transparent crowdfunding',
		'decentralized fundraising',
	],
	openGraph: {
		title: 'KindFi | Community crowdfunding in Latin America',
		description:
			'The first blockchain-powered crowdfunding platform connecting donors with impactful causes. Follow how contributions are released as projects reach milestones.',
		type: 'website',
		url: '/',
		images: [
			{
				url: '/images/artesania.webp',
				alt: 'KindFi — Web3 Crowdfunding for Social Impact',
			},
		],
	},
	twitter: {
		card: 'summary_large_image',
		title: 'KindFi | Community crowdfunding in Latin America',
		description:
			'The first blockchain-powered crowdfunding platform for social and environmental causes. Built on Stellar.',
		images: ['/images/artesania.webp'],
	},
	alternates: {
		canonical: '/',
	},
}

export default function HomePage() {
	return (
		<>
			<Hero />
			<Suspense fallback={<HighlightedProjectsFallback />}>
				<HighlightedProjectsHydration />
			</Suspense>
			<HomeDashboard />
		</>
	)
}
