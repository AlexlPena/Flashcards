import { handle } from '../server/account.ts'

export default { fetch: (request: Request) => handle(request, 'library') }
