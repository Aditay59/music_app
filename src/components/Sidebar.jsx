import { artworkUrl } from '../utils/providerAssets';
import { useEffect, useState } from 'react';
import { MdFavorite } from 'react-icons/md';
import { FaSearch } from 'react-icons/fa';
import { IoLibrary } from 'react-icons/io5';
import SidebarButton from './SidebarButton';
import BrandLogo from './BrandLogo';
import apiClient, { FALLBACK_COVER } from '../Spotify/Spotify';
import { DEMO_PROFILE } from '../data/demoData';
import '../styles/sidebar.css';

const Sidebar = ({ demo }) => {
  const [profile, setProfile] = useState({
    name: demo ? 'Listener' : 'Listener',
    image: demo ? DEMO_PROFILE.images[0].url : FALLBACK_COVER,
  });

  useEffect(() => {
    if (demo) {
      setProfile({
        name: 'Profile',
        image: DEMO_PROFILE.images[0].url,
      });
      return;
    }

    apiClient
      .get('me')
      .then((res) => {
        setProfile({
          name: res.data?.display_name || 'Profile',
          image: res.data?.images?.[0]?.url || FALLBACK_COVER,
        });
      })
      .catch(() => {});
  }, [demo]);

  return (
    <aside className="sidebar-container">
      <div className="sidebar-top">
        <div className="sidebar-brand" title="VibeStream">
          <BrandLogo size={38} />
        </div>
      </div>

      <nav className="sidebar-nav">
        <SidebarButton title="Library" to="/" icon={<IoLibrary />} />
        <SidebarButton title="Search" to="/search" icon={<FaSearch />} />
        <SidebarButton title="Liked" to="/favourites" icon={<MdFavorite />} />
      </nav>

      <div className="sidebar-bottom">
        <SidebarButton
          title="Profile"
          to="/profile"
          icon={
            <img
              src={artworkUrl(profile.image || FALLBACK_COVER)}
              alt={profile.name}
              className="profile-nav-avatar"
              onError={(e) => {
                e.currentTarget.src = FALLBACK_COVER;
              }}
            />
          }
        />
      </div>
    </aside>
  );
};

export default Sidebar;
