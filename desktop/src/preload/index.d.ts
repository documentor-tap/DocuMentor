import type { ApiDocuMentor } from '../shared/api'

declare global {
  interface Window {
    documentor: ApiDocuMentor
  }
}

export {}
