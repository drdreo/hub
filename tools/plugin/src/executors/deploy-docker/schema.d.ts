export interface RailwayTarget {
    serviceId: string;
    environmentId: string;
}

export interface DeployDockerExecutorSchema {
    dockerFile?: string;
    railway?: RailwayTarget;
    registry?: string;
    imageTag?: string;
}
