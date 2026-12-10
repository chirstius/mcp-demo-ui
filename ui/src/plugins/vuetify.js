import '@mdi/font/css/materialdesignicons.css'
import 'vuetify/styles'
import { createVuetify } from 'vuetify'

const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches

export default createVuetify({
  theme: {
    defaultTheme: prefersDark ? 'dark' : 'light',
  },
  defaults: {
    VCard: { rounded: 'lg' },
    VBtn: { rounded: 'lg' },
  },
})
