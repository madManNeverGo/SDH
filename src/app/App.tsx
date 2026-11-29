import { useState } from 'react'
import { Workspace } from '../widgets/workspace'
import { createDemoNetwork } from './model/demoNetwork'
import './App.css'

function App() {
  const [network, setNetwork] = useState(createDemoNetwork)

  return <Workspace network={network} onNetworkChange={setNetwork} />
}

export default App
