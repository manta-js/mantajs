import { Navigate, useParams } from "react-router-dom";

const TargetingRedirect = () => {
  const { id } = useParams();
  return <Navigate replace to={"/b2b/promotions/" + id} />;
};

export default TargetingRedirect;
