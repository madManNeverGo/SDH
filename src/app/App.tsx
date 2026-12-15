import { useState } from 'react'
import { Workspace } from '../widgets/workspace'
import { DemoLevel } from './model/demoNetwork'
import './App.css'

function App() {
  const [network, setNetwork] = useState(() => new DemoLevel().toNetworkState())

  return <Workspace network={network} onNetworkChange={setNetwork} />
}

export default App
