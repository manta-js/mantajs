import { Navigate, useParams } from "react-router-dom";

const TargetingRedirect = () => {
  const { id } = useParams();
  return <Navigate replace to={"/b2b/price-lists/" + id} />;
};

export default TargetingRedirect;
