import {
    Injectable,
    BadRequestException,
    ConflictException,
    NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toPublicUser } from '../users/public-user.mapper.js';
import type { PublicUser } from '../users/public-user.type.js';

const PUBLIC_USER_SELECT = {
    id : true,
    username : true,
    displayName : true,
    avatarId : true,
} satisfies Prisma.UserSelect;

@Injectable()
export class FriendsService {
    constructor(private readonly prisma:PrismaService){}

    async add(userid : number, username : string): Promise<PublicUser>{
        const freind = await this.prisma.user.findUnique({
            where : {username},
            select : PUBLIC_USER_SELECT,
        });

        if(!freind){
            throw new NotFoundException('Utilisateur introuvable');
        }
        if(freind.id === userid)
            throw new BadRequestException('Vous ne pouvez pas vous ajouter vous-même');
        try{
            await this.prisma.friendship.create({
                data : {
                    requesterId: userid,
                    recipientId: freind.id,
                    status: 'ACCEPTED',
                    acceptedAt: new Date(),
                },
            });
        } catch(error){
            if(error instanceof Prisma.PrismaClientKnownRequestError){
                if(error.code == 'P2002'){
                    throw new ConflictException('Une relation existe déjà avec cet utilisateur');
                }
                if(error.code == '2003'){
                    throw new NotFoundException('Un utilisateur de cette relation n’existe plus');
                }
            }
            throw error;
        }
        return toPublicUser(freind);
    }
    async list(userId: number): Promise<PublicUser[]> {
        const friendships = await this.prisma.friendship.findMany({
            where: {
                status: 'ACCEPTED',
            OR: [
                { requesterId: userId },
                { recipientId: userId },
            ],
            },
            select: {
                requesterId: true,
            requester: {
                select: PUBLIC_USER_SELECT,
                },
            recipient: {
                select: PUBLIC_USER_SELECT,
                },
            },
            orderBy: [
                { createdAt: 'desc' },
                { id: 'desc' },
            ],
        });

        return friendships.map((friendship) => {
            const friend =
            friendship.requesterId === userId
                ? friendship.recipient
                : friendship.requester;

            return toPublicUser(friend);
        });
    }
    
    async remove(userId: number, friendId: number): Promise<void> {
        const result = await this.prisma.friendship.deleteMany({
            where: {
                status: 'ACCEPTED',
                OR:[
                    {
                        requesterId:userId,
                        recipientId:friendId, 
                    },
                    {
                        requesterId:friendId,
                        recipientId:userId,
                    },
                ],
            },
        });
        
        if(result.count === 0) {
            throw new NotFoundException('Amitié introuvable');
        }
    }
}
