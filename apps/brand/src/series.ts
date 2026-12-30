import { type Language, type Post, projects } from './content'

// Ordered frames for the two multi-image examples. The final action belongs on the last frame.
type Frame = Pick<Post, 'theme' | 'art'> &
	Record<Language, [title: string, body: string, action: string]>
const sequence: Frame[] = [
	{
		theme: 'lilac',
		art: 'football',
		es: [
			'Una merienda\npara el equipo.',
			'La Escuela de Fútbol Holanda Purral quiere que haya comida y agua en cada práctica.',
			'Alimentación en los entrenamientos',
		],
		en: [
			'A snack for\nthe team.',
			'Escuela de Fútbol Holanda Purral wants children to have food and water at every practice.',
			'Meals at football practice',
		],
	},
	{
		theme: 'ink',
		art: 'meal',
		es: [
			'La primera etapa.',
			'La escuela busca recaudar $500 para comidas, meriendas y agua. La primera meta es de $250.',
			'Meta de la etapa · $250',
		],
		en: [
			'The first milestone.',
			'The school is raising $500 for meals, snacks and water. Its first funding milestone is $250.',
			'Milestone goal · $250',
		],
	},
	{
		theme: 'paper',
		art: 'sprout',
		es: [
			'Cómo seguir\nel avance.',
			'En KindFi podés ver cuánto se recaudó y cuánto se liberó. La escuela puede compartir novedades sobre las compras.',
			'Seguimiento en KindFi',
		],
		en: [
			'How to follow\nthe work.',
			'KindFi shows funds raised and released separately. The school can share updates about what it buys.',
			'Follow along on KindFi',
		],
	},
	{
		theme: 'lime',
		art: 'heart',
		es: [
			'¿Nos ayudás a\ncorrer la voz?',
			'Compartí la campaña con una persona que conozca la escuela o quiera apoyar la alimentación en Purral.',
			'Compartí la campaña',
		],
		en: [
			'Know someone\nin Purral?',
			'Pass the campaign to someone who knows the school or wants to support meals for children in Purral.',
			'Share the campaign',
		],
	},
]
const proposal: Frame = {
	theme: 'lime',
	art: 'heart',
	es: [
		'Una invitación\na tu empresa.',
		'¿Podemos conversar sobre un aporte para la primera etapa? Acordemos el monto, la fecha y cómo informar los resultados.',
		'contact@kindfi.org',
	],
	en: [
		'An invitation to\nyour business.',
		'Could your team support the first milestone? Let’s agree on a contribution, a date and how to report the results.',
		'contact@kindfi.org',
	],
}
export function series(lang: Language, partner: boolean): Post[] {
	return sequence.map((frame, index) => {
		const item = partner && index === sequence.length - 1 ? proposal : frame
		const [title, body, action] = item[lang]
		return {
			...projects.meals,
			place: 'Purral, Costa Rica',
			theme: item.theme,
			art: item.art,
			title,
			body,
			action,
			caption: body,
		}
	})
}
