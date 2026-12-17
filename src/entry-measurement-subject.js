const cabinet=/玄関[\s・の]*収納|下駄箱|靴箱|シューズボックス/;
const explicitRoute=/搬入[\s・の]*(?:経路|ルート)/;

// Cabinet dimensions are distinct from the delivery path. An explicit route
// in the title still describes the path, even when it runs past a cabinet.
export function allowsDeliveryRouteMatch(title,area=''){
 return explicitRoute.test(title)||!cabinet.test(title)&&(!cabinet.test(area)||explicitRoute.test(area));
}
