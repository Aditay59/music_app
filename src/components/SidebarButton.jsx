import { Link, useLocation } from 'react-router-dom';
import { IconContext } from 'react-icons';
import '../styles/sidebarbutton.css';

const SidebarButton = ({ title, to, icon, handleSignOut }) => {
  const location = useLocation();
  const isActive = to ? location.pathname === to : false;

  if (handleSignOut) {
    return (
      <button
        type="button"
        className="btn-body btn-signout"
        onClick={handleSignOut}
        title={title}
      >
        <IconContext.Provider value={{ size: '20px', className: 'btn-icon' }}>
          {icon}
          <p className="btn-title">{title}</p>
        </IconContext.Provider>
      </button>
    );
  }

  return (
    <Link to={to} className="sidebar-link" title={title}>
      <div className={isActive ? 'btn-body active' : 'btn-body'}>
        <IconContext.Provider value={{ size: '20px', className: 'btn-icon' }}>
          {icon}
          <p className="btn-title">{title}</p>
        </IconContext.Provider>
      </div>
    </Link>
  );
};

export default SidebarButton;
