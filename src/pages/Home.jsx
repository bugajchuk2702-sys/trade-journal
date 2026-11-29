import React from 'react'
import Dashboard from '../components/Dashboard.jsx'

// Главная: метрики и кривая капитала. Планы недели живут во вкладке Weekly Plan.
export default function Home({ go }) {
  return <Dashboard go={go} />
}
