'use client'

import type { EscrowType } from '@trustless-work/escrow'
import { CircleAlert, CircleCheck } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { logger } from '@/lib/logger'
import { useEscrow } from '~/hooks/contexts/use-escrow.context'
import { useDonationSigner } from '~/hooks/escrow/use-donation-signer'
import { useAuth } from '~/hooks/use-auth'
import { useKycRequiredGate } from '~/hooks/use-kyc-required-gate'
import {
	DonationAttempt,
	DonationCheckoutError,
	DonationNotSubmittedError,
	type DonationWalletChoice,
	prepareDonationCheckout,
} from '~/lib/donations/donation-checkout'
import { zodResolver } from '~/lib/form/zod-resolver'
import { trackOnboardingPath } from '~/lib/pollar/analytics'
import {
	CAMPAIGN_COMPLETE_DONATION_MESSAGE,
	isProjectAcceptingDonations,
	isProjectCampaignComplete,
	PROJECT_NOT_ACCEPTING_DONATIONS_MESSAGE,
	type ProjectStatus,
} from '~/lib/projects/project-status'
import { fundEscrowViaTrustlessProxy } from '~/lib/services/trustless-fund-escrow.client'
import type { ProjectDetail } from '~/lib/types/project/project-detail.types'
import type { EscrowApiVersion } from '~/lib/utils/escrow/resolve-escrow-api-version'
import { submitTrustlessEscrowXdr } from '~/lib/utils/escrow/trustless-submit'
import { buildFormSchema, type FormValues } from '../types'

interface UseProjectSidebarFormSubmitParams {
	project: ProjectDetail
	isGoalReached: boolean
	escrowData: { trustline?: { address?: string } } | null | undefined
	fetchEscrowBalance: () => Promise<void>
	resolveEscrowTypeForFunding: () => Promise<{
		escrowType: EscrowType
		apiVersion: EscrowApiVersion
	}>
}

export function useProjectSidebarFormSubmit({
	project,
	isGoalReached,
	escrowData,
	fetchEscrowBalance,
	resolveEscrowTypeForFunding,
}: UseProjectSidebarFormSubmitParams) {
	const { sendTransaction } = useEscrow()
	const { user } = useAuth()
	const [walletChoice, setWalletChoice] = useState<DonationWalletChoice>('external')
	const { prepareDonationSigner, embeddedAvailable } = useDonationSigner(user?.id, walletChoice)
	const attempt = useRef(new DonationAttempt())
	const [needsReview, setNeedsReview] = useState(false)
	const kycGate = useKycRequiredGate(user?.id ?? '')

	const hasEscrow = Boolean(project.escrowContractAddress)

	const formSchema = useMemo(() => buildFormSchema(project.minInvestment), [project.minInvestment])

	const form = useForm<FormValues>({
		resolver: zodResolver(formSchema),
		mode: 'onBlur',
		defaultValues: {
			investmentAmount: hasEscrow && project.minInvestment > 0 ? project.minInvestment : 0,
		},
	})

	const onSubmit = async (data: FormValues) => {
		if (attempt.current.busy || attempt.current.needsReview) return
		if (!user?.id) {
			toast.error('Sign in to donate', {
				description: 'Create an account or sign in to support this project.',
				icon: <CircleAlert className="text-destructive" />,
			})
			return
		}

		if (!project.escrowContractAddress) {
			toast.error('Escrow is not configured for this project', {
				icon: <CircleAlert className="text-destructive" />,
			})
			return
		}

		if (isGoalReached) {
			toast.error('Funding goal reached', {
				description:
					'This project has met its fundraising goal and is no longer accepting donations.',
				icon: <CircleAlert className="text-destructive" />,
			})
			return
		}

		const projectStatus = (project.status ?? 'draft') as ProjectStatus
		if (!isProjectAcceptingDonations(projectStatus)) {
			const isComplete = isProjectCampaignComplete(projectStatus)
			toast.error(isComplete ? 'Campaign complete' : 'Donations unavailable', {
				description: isComplete
					? CAMPAIGN_COMPLETE_DONATION_MESSAGE
					: PROJECT_NOT_ACCEPTING_DONATIONS_MESSAGE,
				icon: <CircleAlert className="text-destructive" />,
			})
			return
		}

		if (!attempt.current.begin()) return
		let failed = false
		try {
			const checkout = await prepareDonationCheckout({
				amount: data.investmentAmount,
				minimum: project.minInvestment,
				preflight: () => kycGate.preflight('donate', { amount: data.investmentAmount }),
				resolveEscrow: resolveEscrowTypeForFunding,
				prepareSigner: () =>
					prepareDonationSigner({ projectId: project.id, amount: data.investmentAmount }, () => {
						attempt.current.submissionStarted = true
					}),
			})
			if (!checkout) return
			const { escrowType, apiVersion } = checkout.escrow
			const donationSigner = checkout.signer
			const signer = donationSigner.address
			await donationSigner.assertSigner()

			const fundResponse = await fundEscrowViaTrustlessProxy(
				{
					amount: data.investmentAmount,
					contractId: project.escrowContractAddress,
					signer,
				},
				escrowType,
				apiVersion,
			)

			if (fundResponse.status !== 'SUCCESS' || !fundResponse.unsignedTransaction) {
				throw new Error(fundResponse.error ?? 'No unsigned transaction returned')
			}

			const sendResult = await submitTrustlessEscrowXdr(
				fundResponse.unsignedTransaction,
				donationSigner.signAndSubmit,
				async (signedXdr) => {
					await donationSigner.assertSigner()
					attempt.current.submissionStarted = true
					return sendTransaction(signedXdr)
				},
				signer,
			)

			const txHash =
				sendResult && 'txHash' in sendResult && typeof sendResult.txHash === 'string'
					? sendResult.txHash
					: undefined
			const formattedAmount = new Intl.NumberFormat(undefined, {
				style: 'currency',
				currency: 'USD',
				maximumFractionDigits: 0,
			}).format(data.investmentAmount)

			let contributionSynced = !user?.id

			if (user?.id) {
				try {
					const response = await fetch('/api/contributions/create', {
						method: 'POST',
						headers: {
							'Content-Type': 'application/json',
						},
						body: JSON.stringify({
							projectId: project.id,
							contractId: project.escrowContractAddress,
							amount: data.investmentAmount,
							transactionHash: txHash,
							walletAddress: signer ?? undefined,
						}),
					})

					if (response.ok) {
						contributionSynced = true
					} else {
						const errorData = await response.json().catch(() => null)
						logger.error('Failed to create contribution:', errorData)
					}
				} catch (error) {
					logger.error('Error creating contribution record:', error)
				}
			}

			if (contributionSynced) {
				trackOnboardingPath(
					walletChoice === 'embedded' ? 'pollar' : 'legacy_passkey',
					'donation_completed',
				)
				toast.success('Thank you for your support!', {
					description: `You've donated ${formattedAmount}`,
					icon: <CircleCheck className="text-primary" />,
				})
			} else {
				const txHint = txHash ? `Transaction: ${txHash.slice(0, 8)}…${txHash.slice(-8)}. ` : ''
				toast.warning('Payment sent — sync pending', {
					description: `${txHint}Your on-chain donation succeeded, but project totals may not update yet. Refresh this page in a few minutes or contact support with your transaction hash if it is still missing.`,
					duration: 15_000,
				})
			}

			void fetchEscrowBalance().catch((error) =>
				logger.error('Unable to refresh donation balance:', error),
			)
		} catch (error) {
			failed = true
			if (error instanceof DonationNotSubmittedError) attempt.current.submissionStarted = false
			if (attempt.current.submissionStarted) setNeedsReview(true)
			logger.error('Fund escrow error:', error)

			let errorMessage = ''
			let apiErrorMessage = ''

			if (error instanceof Error) {
				errorMessage = error.message
			} else if (typeof error === 'object' && error !== null) {
				if ('response' in error && error.response) {
					const response = error.response as {
						data?: { message?: string; error?: string }
					}
					if (response.data?.message) {
						apiErrorMessage = response.data.message
					} else if (response.data?.error) {
						apiErrorMessage = response.data.error
					}
				}
				errorMessage = String(error)
			} else {
				errorMessage = String(error)
			}

			const combinedMessage = `${errorMessage} ${apiErrorMessage}`.toLowerCase()

			let userFriendlyMessage = "We couldn't process your donation. Please try again."

			if (
				combinedMessage.includes('storage, missingvalue') ||
				combinedMessage.includes('missingvalue') ||
				(combinedMessage.includes('balance') && combinedMessage.includes('non-existing'))
			) {
				const tokenAddress = escrowData?.trustline?.address
				if (tokenAddress) {
					userFriendlyMessage = `Your wallet needs to establish a trustline for the token (${tokenAddress.slice(0, 8)}...) before donating. Please ensure your wallet has approved this token contract.`
				} else {
					userFriendlyMessage =
						'Your wallet needs to establish a trustline for the token before donating. Please ensure your wallet has approved the token contract.'
				}
			} else if (
				combinedMessage.includes('insufficient funds') ||
				combinedMessage.includes('sufficient funds')
			) {
				userFriendlyMessage =
					'Insufficient funds. Please ensure your wallet has enough token balance.'
			} else if (combinedMessage.includes('trustline')) {
				userFriendlyMessage =
					'Trustline required. Your wallet needs to establish a trustline for the token before donating.'
			} else if (
				(combinedMessage.includes('main net') && combinedMessage.includes('test net')) ||
				combinedMessage.includes('network mismatch')
			) {
				userFriendlyMessage =
					'Your wallet and KindFi are on different Stellar networks. In Freighter, open Settings → Network, select Main Net, disconnect and reconnect your wallet here, then try again.'
			} else if (combinedMessage.includes("reading 'approved'")) {
				userFriendlyMessage =
					'Escrow configuration mismatch. This project may be using the wrong escrow type for donations. Please contact the project owner or try again after refreshing the page.'
			} else if (
				combinedMessage.includes('no escrow found') ||
				combinedMessage.includes('not indexed')
			) {
				userFriendlyMessage =
					'This escrow is still syncing with Trustless Work. Refresh in a minute and try again, or contact support if donations keep failing.'
			} else if (error instanceof DonationCheckoutError) {
				userFriendlyMessage = error.message
			} else if (apiErrorMessage) {
				userFriendlyMessage = apiErrorMessage
			}

			toast.error('Donation failed', {
				description: attempt.current.submissionStarted
					? `${userFriendlyMessage} Check your wallet activity before making another donation; submission may have reached the network.`
					: userFriendlyMessage,
				icon: <CircleAlert className="text-destructive" />,
			})
		} finally {
			attempt.current.finish(failed)
		}
	}

	return { form, onSubmit, kycGate, walletChoice, setWalletChoice, embeddedAvailable, needsReview }
}
