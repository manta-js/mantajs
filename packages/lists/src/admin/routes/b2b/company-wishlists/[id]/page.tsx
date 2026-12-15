import Detail, { loader as detailLoader, handle as detailHandle } from "../../../lists/[id]/page";

// Native Admin discovery requires declarations in this route module.
export const loader = detailLoader;
export const handle = detailHandle;
export default Detail;
