const cabinet=/玄関[\s・の]*収納|下駄箱|(?:靴|下足)(?:箱|入れ)|シューズボックス/;
const explicitRoute=/搬入[\s・の]*(?:経路|ルート)/;

// Cabinet dimensions are distinct from the delivery path. An explicit route
// in the title still describes the path, even when it runs past a cabinet.
export function allowsDeliveryRouteMatch(title,area=''){
 if(explicitRoute.test(title))return true;
 if(cabinet.test(title))return false;
 // The form can store “玄関” as the area and “収納の幅” as the title.
 return explicitRoute.test(area)||!cabinet.test(area+' '+title);
}
