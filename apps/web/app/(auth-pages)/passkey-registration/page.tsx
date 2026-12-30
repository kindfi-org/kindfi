import { redirect } from 'next/navigation'
import { PasskeyRegistrationComponent } from '~/components/pages/auth/passkey-registration'
import { isPasskeyAuthEnabled } from '~/lib/auth/passkey-availability'

export default function PasskeyRegistrationPage() {
	if (!isPasskeyAuthEnabled()) redirect('/sign-up')

	return <PasskeyRegistrationComponent />
}
