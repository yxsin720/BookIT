import { Routes, Route, Navigate } from 'react-router-dom'
import Layout from './components/Layout.jsx'
import RotaProtegida from './components/RotaProtegida.jsx'
import RotaPublica from './components/RotaPublica.jsx'
import Home from './pages/Home.jsx'
import Login from './pages/Login.jsx'
import Registo from './pages/Registo.jsx'
import NovaReserva from './pages/NovaReserva.jsx'
import Opcoes from './pages/Opcoes.jsx'
import MinhasReservas from './pages/MinhasReservas.jsx'
import Recursos from './pages/Recursos.jsx'
import Problemas from './pages/Problemas.jsx'
import PainelGestor from './pages/PainelGestor.jsx'
import EstadoSistema from './pages/EstadoSistema.jsx'
import Utilizadores from './pages/Utilizadores.jsx'
import Auditoria from './pages/Auditoria.jsx'

export default function App() {
  return (
    <Routes>
      <Route index element={<Home />} />

      <Route element={<RotaPublica />}>
        <Route path="login" element={<Login />} />
        <Route path="registo" element={<Registo />} />
      </Route>

      <Route element={<Layout />}>
        <Route element={<RotaProtegida />}>
          <Route path="nova-reserva" element={<NovaReserva />} />
          <Route path="opcoes" element={<Opcoes />} />
          <Route path="minhas-reservas" element={<MinhasReservas />} />
          <Route path="recursos" element={<Recursos />} />
          <Route path="problemas" element={<Problemas />} />
        </Route>

        <Route element={<RotaProtegida perfis={['gestor', 'administrador']} />}>
          <Route path="gestor" element={<PainelGestor />} />
        </Route>

        {/* Só o administrador: utilizadores, estado do sistema e registo de auditoria */}
        <Route element={<RotaProtegida perfis={['administrador']} />}>
          <Route path="estado" element={<EstadoSistema />} />
          <Route path="utilizadores" element={<Utilizadores />} />
          <Route path="auditoria" element={<Auditoria />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}