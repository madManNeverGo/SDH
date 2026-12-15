import { useState } from 'react'
import { Workspace } from '../widgets/workspace'
import { demoNetwork } from './model/demoNetwork'
import './App.css'

function App() {
  const [network, setNetwork] = useState(demoNetwork)

  return <Workspace network={network} onNetworkChange={setNetwork} />
}

export default App
