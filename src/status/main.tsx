import '@fontsource-variable/overpass'
import { createRoot } from 'react-dom/client'
import '../ui/styles.css'
import { Status } from './Status.tsx'
import './status.css'

createRoot(document.getElementById('root')!).render(<Status />)
