import ProfileWithAvatar from "../ProfileWithAvatar";
import ProfileBadge from "../ProfileBadge";
import Loader from "../Loader";

const VolunteerProfileInfo = ({ volunteer, showAuthBadge = false }) => {
  if (!volunteer) return <Loader />;

  return (
    <section>
      <div className="flex items-center justify-between">
        <ProfileWithAvatar user={volunteer} showAuthBadge={showAuthBadge} />
        <ProfileBadge rank={volunteer?.rank} />
      </div>
    </section>
  );
};

export default VolunteerProfileInfo;