export const languages = ['es', 'en'] as const
export type Language = (typeof languages)[number]
export type Art = 'football' | 'heart' | 'meal' | 'sprout'
export type Theme = 'lilac' | 'ink' | 'lime' | 'paper'
export type Copy = { title: string; body: string; action: string; caption: string }
export type Post = Copy & { place: string; url: string; art: Art; theme: Theme }
export type Entry = {
	id: string
	channel: string
	project: keyof typeof projects
	theme: Theme
	art: Art
	check: string
} & Record<Language, Copy>
const directory = 'https://www.kindfi.org/projects'
export const projects = {
	meals: { place: 'Purral, Costa Rica', url: `${directory}/no-child-should-play-hungry` },
	team: { place: 'Purral, Costa Rica', url: `${directory}/every-child-deserves-a-team` },
	ailani: {
		place: 'Costa Rica',
		url: `${directory}/un-corazon-por-ailani-ayudemos-a-salvar-su-vida`,
	},
	kindfi: { place: 'Latinoamérica', url: directory },
}
export const tagline = {
	es: 'Apoya el trabajo. Mira cómo crece.',
	en: 'Give to the work. See what grows.',
}
export const bio = {
	es: 'Apoyá proyectos de comunidades latinoamericanas y seguí el avance de cada etapa.',
	en: 'Support community projects across Latin America and follow their progress, milestone by milestone.',
}
export function original(entry: Entry, lang: Language): Post {
	const project = projects[entry.project]
	return {
		...entry[lang],
		...project,
		place: entry.project === 'kindfi' && lang === 'en' ? 'Latin America' : project.place,
		art: entry.art,
		theme: entry.theme,
	}
}

// Stable IDs keep local edits attached to the correct post when the plan changes.
export const plan: Entry[] = [
	{
		id: 'purral-meals',
		project: 'meals',
		channel: 'Instagram · WhatsApp',
		theme: 'lilac',
		art: 'football',
		check: 'Confirm the school is still collecting for food and water.',
		es: {
			title: 'Que nadie entrene\ncon hambre.',
			body: 'La Escuela de Fútbol Holanda Purral quiere ofrecer comida y agua a los niños en cada práctica.',
			action: 'Compartí la campaña',
			caption:
				'Algunos chicos llegan a entrenar sin haber almorzado. La Escuela de Fútbol Holanda Purral busca ofrecerles comida y agua. ¿Compartís la campaña con alguien del barrio?',
		},
		en: {
			title: 'No child should\ntrain hungry.',
			body: 'Escuela de Fútbol Holanda Purral wants to offer food and water to children at football practice.',
			action: 'Share the campaign',
			caption:
				'Some children arrive at football practice in Purral without having had lunch. The school wants to provide meals and water. Would you share the campaign with someone who knows the community?',
		},
	},
	{
		id: 'first-milestone',
		project: 'meals',
		channel: 'Instagram · Facebook',
		theme: 'ink',
		art: 'meal',
		check:
			'Check both goals, the remaining need and the payment method. Update the ask if the first goal is met.',
		es: {
			title: 'La primera meta\nes de $250.',
			body: 'La Escuela de Fútbol Holanda Purral busca cubrir comidas, meriendas y agua para los entrenamientos.',
			action: 'Apoyá la primera etapa',
			caption:
				'La Escuela de Fútbol Holanda Purral busca $500 para comidas, meriendas y agua. Su primera meta es de $250. Si está a tu alcance, aportá con USDC en Stellar desde la campaña.',
		},
		en: {
			title: 'The first goal\nis $250.',
			body: 'Escuela de Fútbol Holanda Purral is raising funds for meals, snacks and water at football practice.',
			action: 'Support the first milestone',
			caption:
				'Escuela de Fútbol Holanda Purral is raising $500 for meals, snacks and water. Its first goal is $250. If you can help, donate USDC on Stellar through the campaign.',
		},
	},
	{
		id: 'local-partner',
		project: 'meals',
		channel: 'LinkedIn · WhatsApp',
		theme: 'lime',
		art: 'football',
		check: 'Confirm the school welcomes introductions. Never promise a match without a commitment.',
		es: {
			title: '¿Conocés a alguien\ncon una soda?',
			body: 'Buscamos un comercio que quiera apoyar la alimentación de los chicos de la Escuela de Fútbol Holanda Purral.',
			action: 'Hacé la presentación',
			caption:
				'¿Conocés una soda, panadería o supermercado cerca de Purral que quiera apoyar a la escuela de fútbol? Nos ayudaría mucho una presentación. Escribinos a contact@kindfi.org.',
		},
		en: {
			title: 'Know a local\nbusiness owner?',
			body: 'We’d love to meet someone who could help provide food for children at Escuela de Fútbol Holanda Purral.',
			action: 'Make an introduction',
			caption:
				'Know a bakery, café or grocery store near Purral that might want to support the football school? An introduction would help. Reach us at contact@kindfi.org.',
		},
	},
	{
		id: 'community',
		project: 'kindfi',
		channel: 'X · LinkedIn',
		theme: 'paper',
		art: 'sprout',
		check: 'Open the directory and confirm the listed projects are accepting donations.',
		es: {
			title: '¿Qué se mueve\nen tu comunidad?',
			body: 'En KindFi podés conocer a los equipos locales, ver sus planes y seguir cada etapa de una campaña.',
			action: 'Explorá los proyectos',
			caption:
				'Hay gente organizando en su barrio lo que le gustaría ver cambiar. ¿Qué proyecto te gustaría seguir de cerca? Elegí uno en KindFi.',
		},
		en: {
			title: 'What’s growing\nnear you?',
			body: 'Meet local teams on KindFi. Read their plans and follow each stage of a campaign.',
			action: 'Explore projects',
			caption:
				'A good place to start is a project close to home. Choose a campaign, meet the team and see what they want to do next.',
		},
	},
	{
		id: 'purral-team',
		project: 'team',
		channel: 'Instagram · Facebook',
		theme: 'lime',
		art: 'football',
		check:
			'Confirm reopening status and equipment list with the school. Check the release amounts before quoting figures.',
		es: {
			title: 'Volver a jugar\nen Purral.',
			body: 'La escuela de fútbol quiere volver a abrir. Busca uniformes, balones y conos para las prácticas.',
			action: 'Conocé la campaña',
			caption:
				'La Escuela de Fútbol Holanda Purral quiere volver a reunir al equipo. Su campaña incluye uniformes, balones y materiales de entrenamiento. Mirá el plan para reabrir la escuela.',
		},
		en: {
			title: 'Back on the pitch\nin Purral.',
			body: 'The football school wants to reopen. It needs uniforms, footballs and cones for practice.',
			action: 'Read the campaign',
			caption:
				'Escuela de Fútbol Holanda Purral wants to bring the team back together. Its equipment campaign covers uniforms, footballs and training materials. See the reopening plan.',
		},
	},
	{
		id: 'share-team',
		project: 'team',
		channel: 'WhatsApp · Stories',
		theme: 'lilac',
		art: 'football',
		check: 'Ask a coach to verify the request and use the equipment link, separate from meals.',
		es: {
			title: '¿Quién te enseñó\na jugar?',
			body: 'La Escuela de Fútbol Holanda Purral busca equipo para volver a recibir a los chicos en la cancha.',
			action: 'Pasale el enlace',
			caption:
				'Pensá en la persona que te enseñó a jugar. ¿Le pasarías esta campaña de la Escuela de Fútbol Holanda Purral para conseguir equipo?',
		},
		en: {
			title: 'Who taught you\nto play?',
			body: 'Escuela de Fútbol Holanda Purral needs training equipment to welcome children back onto the pitch.',
			action: 'Pass the link along',
			caption:
				'Think of the person who taught you to play. Would you send them the campaign for training equipment at Escuela de Fútbol Holanda Purral?',
		},
	},
	{
		id: 'what-moves',
		project: 'kindfi',
		channel: 'Instagram · X',
		theme: 'ink',
		art: 'sprout',
		check: 'Verify the current campaign page still displays raised and released amounts.',
		es: {
			title: '¿Qué pasó con\nmi aporte?',
			body: 'Cada proyecto muestra cuánto se recaudó y cuánto se liberó. Son dos momentos distintos.',
			action: 'Seguí una campaña',
			caption:
				'Cuando donás, los fondos quedan en custodia. Al aprobar una etapa, el equipo puede solicitar el desembolso. En la página del proyecto podés ver cuánto se ha liberado.',
		},
		en: {
			title: 'Where did my\ndonation go?',
			body: 'A campaign shows how much people gave and how much has been released. Those happen at different times.',
			action: 'Follow a campaign',
			caption:
				'Donations are held in escrow. After a milestone is approved, the team can request a release. The project page shows how much has been released.',
		},
	},
	{
		id: 'ailani',
		project: 'ailani',
		channel: 'Facebook · WhatsApp',
		theme: 'lilac',
		art: 'heart',
		check:
			'Get fresh family approval for the wording, name, timing and channels. Use the public page only. If unavailable, share the community post instead.',
		es: {
			title: 'Un corazón\npara Ailani.',
			body: 'En Costa Rica, la familia de Ailani está reuniendo fondos para su tratamiento. Leé su historia en KindFi.',
			action: 'Conocé su historia',
			caption:
				'La familia de Ailani comparte su historia y el objetivo de la campaña en KindFi. Para conocer los detalles, consultá la publicación de la familia.',
		},
		en: {
			title: 'A heart\nfor Ailani.',
			body: 'In Costa Rica, Ailani’s family is raising funds for her treatment. Read their story on KindFi.',
			action: 'Read their story',
			caption:
				'Ailani’s family has shared their story and the purpose of their fundraiser. Read the campaign in their own words on KindFi.',
		},
	},
	{
		id: 'one-introduction',
		project: 'kindfi',
		channel: 'LinkedIn · X',
		theme: 'paper',
		art: 'heart',
		check: 'Confirm contact@kindfi.org is monitored and a teammate can reply.',
		es: {
			title: 'Una presentación\ntambién ayuda.',
			body: 'Buscamos empresas que quieran apoyar una campaña de su comunidad. Conectar a dos personas puede ser el primer paso.',
			action: 'Conectanos',
			caption:
				'¿En tu empresa hay un equipo que apoya iniciativas comunitarias? Nos gustaría presentarle un proyecto local. Escribinos a contact@kindfi.org.',
		},
		en: {
			title: 'An introduction\nhelps, too.',
			body: 'We’re looking for businesses that want to support a local campaign. You might know just the right person.',
			action: 'Connect us',
			caption:
				'Does your company have a community giving team? We’d love to introduce them to a local project. Please reach out at contact@kindfi.org.',
		},
	},
	{
		id: 'meal-plan',
		project: 'meals',
		channel: 'Instagram · WhatsApp',
		theme: 'paper',
		art: 'meal',
		check:
			'Confirm that donations remain open and the campaign link loads. Add only organizer-approved costs.',
		es: {
			title: 'Después del\nentrenamiento.',
			body: 'La escuela de Purral quiere que al terminar la práctica haya algo para comer y agua para tomar.',
			action: 'Apoyá la campaña',
			caption:
				'La Escuela de Fútbol Holanda Purral busca ofrecer meriendas y agua en las prácticas. Si está a tu alcance, podés aportar con USDC en Stellar desde la campaña.',
		},
		en: {
			title: 'After the final\nwhistle.',
			body: 'The school in Purral wants children to have something to eat and water to drink after practice.',
			action: 'Support the campaign',
			caption:
				'Escuela de Fútbol Holanda Purral is raising funds for snacks and water at practice. If you can, contribute with USDC on Stellar through the campaign.',
		},
	},
	{
		id: 'progress',
		project: 'meals',
		channel: 'Facebook · Instagram',
		theme: 'ink',
		art: 'football',
		check:
			'For a numerical update, reconcile the totals, add an as-of date and distinguish released funds from purchases.',
		es: {
			title: '¿Cómo va la\ncampaña?',
			body: 'La página del proyecto de alimentación de Purral muestra la recaudación y los desembolsos por etapa.',
			action: 'Revisá el avance',
			caption:
				'La escuela tiene una campaña para comidas, meriendas y agua. Consultá la página del proyecto para ver cuánto se ha recaudado y cuánto se ha liberado.',
		},
		en: {
			title: 'How is the\ncampaign going?',
			body: 'The Purral meals project shows funds raised and funds released for each stage of the work.',
			action: 'Check progress',
			caption:
				'The school is raising funds for meals, snacks and water. Visit the project page for the latest totals raised and released.',
		},
	},
	{
		id: 'thanks',
		project: 'kindfi',
		channel: 'Stories · LinkedIn',
		theme: 'lime',
		art: 'sprout',
		check: 'Keep this as a general thank-you. Add results only with evidence from organizers.',
		es: {
			title: 'Gracias por abrir\nuna puerta.',
			body: 'A quienes le pasaron una campaña a un amigo o acercaron un comercio a una escuela, gracias por hacer el contacto.',
			action: 'Encontrá otra causa',
			caption:
				'Una conversación puede acercar un proyecto a la persona indicada. Gracias a quienes comparten las campañas con su comunidad. ¿Cuál te gustaría seguir ahora?',
		},
		en: {
			title: 'Thank you for\nopening doors.',
			body: 'To everyone who sent a campaign to a friend or connected a school with a business, thank you for making the introduction.',
			action: 'Find another cause',
			caption:
				'A conversation can bring a project to just the right person. Thank you for sharing campaigns with your community. Which project would you like to follow next?',
		},
	},
]
