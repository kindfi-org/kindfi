import { useState } from 'react'

/**
 * Configuration options for form validation rules
 * @interface ValidationRules
 * @property {boolean} [email] - Enable email format validation
 * @property {boolean} [password] - Enable password validation
 * @property {number} [minLength] - Minimum length requirement for password
 */
interface ValidationRules {
	email?: boolean
	password?: boolean
	minLength?: number
}
type ValidFieldName = 'email'

export function useFormValidation(rules: ValidationRules = {}) {
	const [isEmailInvalid, setIsEmailInvalid] = useState(false)

	const resetValidation = () => {
		setIsEmailInvalid(false)
	}

	const validateEmail = (value: string) => {
		if (!rules.email) return
		const emailRegex = /^[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/
		const newEmailValidation = emailRegex.test(value)
		setIsEmailInvalid(!newEmailValidation)
	}

	const validateField = (name: ValidFieldName, value: string) => {
		switch (name) {
			case 'email':
				validateEmail(value)
				break
			default:
				break
		}
	}

	const handleValidation = (e: React.ChangeEvent<HTMLInputElement & { name: ValidFieldName }>) => {
		const { name, value } = e.target
		validateField(name, value)
	}

	return {
		isEmailInvalid,
		handleValidation,
		validateEmail,
		resetValidation,
	}
}
