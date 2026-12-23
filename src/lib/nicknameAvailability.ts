export async function getNicknameAvailability(nickname: string) {
  const response = await fetch(
    `/api/auth/nickname-availability?nickname=${encodeURIComponent(nickname)}`,
  )
  const body = await response.json() as {
    success?: boolean
    data?: { available?: boolean }
    message?: string
  }
  return {
    success: response.ok && body.success === true,
    available: body.data?.available === true,
    message: body.message,
  }
}
